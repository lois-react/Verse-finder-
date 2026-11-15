'use strict';
/*
 * Verse Finder – Electron main process.
 *  - Reads the KJV JSON once at launch and hands it to the operator window.
 *  - Operator window stays on the laptop; the projector window opens full screen
 *    on an external display (falls back to in-window full screen with one screen).
 *  - Global shortcuts blank / move verses while another app has focus.
 */
const { app, BrowserWindow, ipcMain, screen, globalShortcut, Menu, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

const isMac = process.platform === 'darwin';
const ROOT = path.join(__dirname, '..');
const PRELOAD = path.join(__dirname, 'preload.js');

// Global shortcuts: work even when Verse Finder is not the focused app.
// Control+Alt is ⌃⌥ on a Mac. Change these here if they clash with something on your machine.
const GLOBAL_SHORTCUTS = [
  { accel: 'Control+Alt+Right', command: 'next', label: 'Next verse' },
  { accel: 'Control+Alt+Left', command: 'prev', label: 'Previous verse' },
  { accel: 'Control+Alt+Shift+Right', command: 'nextChapter', label: 'Next chapter' },
  { accel: 'Control+Alt+Shift+Left', command: 'prevChapter', label: 'Previous chapter' },
  { accel: 'Control+Alt+B', command: 'blank', label: 'Blank / unblank' },
];

let operatorWin = null;
let projectorWin = null;
let projectorDisplayId = null;   // display the projector window is on
let preferredDisplayId = null;   // chosen in the Present > Projector screen menu (null = automatic)
let lastSlide = null;            // last slide sent to the projector, replayed when it (re)opens
let shortcutFailures = [];

// ---------- Bible data ----------
// KJV is read at launch; other versions the first time they are picked. Each is read once
// and kept in memory. All are public domain and line up verse-for-verse with the KJV.
const VERSIONS = [
  { code: 'kjv', short: 'KJV', name: 'King James Version' },
  { code: 'bsb', short: 'BSB', name: 'Berean Standard Bible' },
  { code: 'nheb', short: 'NHEB', name: 'New Heart English Bible' },
  { code: 'asv', short: 'ASV', name: 'American Standard Version' },
  { code: 'bbe', short: 'BBE', name: 'Bible in Basic English' },
  { code: 'ylt', short: 'YLT', name: "Young's Literal Translation" },
  { code: 'darby', short: 'Darby', name: 'Darby Bible' },
];
const bibleCache = new Map();
function readBible(code) {
  if (!VERSIONS.some(v => v.code === code)) code = 'kjv';
  if (!bibleCache.has(code)) bibleCache.set(code, fs.readFileSync(path.join(ROOT, 'data', `${code}.json`), 'utf8'));
  return bibleCache.get(code);
}
readBible('kjv');
ipcMain.handle('bible:versions', () => VERSIONS);
ipcMain.handle('bible:get', (_e, code) => readBible(code || 'kjv'));

// ---------- songs, slides and notes: JSON files in the app's data folder ----------
// Mac: ~/Library/Application Support/Verse Finder   Windows: %APPDATA%\Verse Finder
const STORE_KEYS = new Set(['library', 'notes', 'queue']);
const storePath = key => path.join(app.getPath('userData'), `${key}.json`);
ipcMain.handle('store:get', (_e, key) => {
  if (!STORE_KEYS.has(key)) return null;
  try { return JSON.parse(fs.readFileSync(storePath(key), 'utf8')); } catch (e) { return null; }
});
ipcMain.handle('store:set', (_e, key, value) => {
  if (!STORE_KEYS.has(key)) return false;
  const file = storePath(key), tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Keep one backup, then write to a temp file and swap, so a crash never leaves a half-written file.
  try { if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak'); } catch (e) {}
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
  return true;
});
// "Save as file" for notes and song exports.
ipcMain.handle('file:save', async (_e, { name, text }) => {
  const win = operatorWin && !operatorWin.isDestroyed() ? operatorWin : undefined;
  const ext = path.extname(String(name)).slice(1) || 'txt';
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), path.basename(String(name))),
    filters: [{ name: ext === 'json' ? 'Verse Finder songs' : 'Text', extensions: [ext] }],
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, String(text));
  return path.basename(filePath);
});

// ---------- displays ----------
function operatorDisplay() {
  if (operatorWin && !operatorWin.isDestroyed()) return screen.getDisplayMatching(operatorWin.getBounds());
  return screen.getPrimaryDisplay();
}
function displayName(d) {
  const size = `${d.size.width}×${d.size.height}`;
  return d.label ? `${d.label} (${size})` : size;
}
// Displays other than the one the operator window is on.
function externalDisplays() {
  const op = operatorDisplay();
  return screen.getAllDisplays().filter(d => d.id !== op.id);
}
function pickProjectorDisplay() {
  const ext = externalDisplays();
  if (!ext.length) return null;
  return ext.find(d => d.id === preferredDisplayId)
    // Prefer a screen that is not the built-in panel, then the largest.
    || ext.slice().sort((a, b) => (a.internal === b.internal ? 0 : a.internal ? 1 : -1)
      || (b.size.width * b.size.height) - (a.size.width * a.size.height))[0];
}

function screensInfo() {
  const target = projectorOpen() ? screen.getAllDisplays().find(d => d.id === projectorDisplayId) : pickProjectorDisplay();
  return {
    external: !!pickProjectorDisplay(),
    name: target ? displayName(target) : null,
    projectorOpen: projectorOpen(),
    shortcuts: GLOBAL_SHORTCUTS.map(s => ({ ...s, ok: !shortcutFailures.includes(s.accel) })),
  };
}
function sendToOperator(channel, payload) {
  if (operatorWin && !operatorWin.isDestroyed()) operatorWin.webContents.send(channel, payload);
}
function notifyScreens() {
  sendToOperator('screens', screensInfo());
  buildMenu();
}

// ---------- operator window ----------
function createOperator() {
  const wa = screen.getPrimaryDisplay().workArea;
  operatorWin = new BrowserWindow({
    width: Math.min(1280, wa.width), height: Math.min(840, wa.height),
    x: wa.x + Math.max(0, Math.round((wa.width - Math.min(1280, wa.width)) / 2)),
    y: wa.y + Math.max(0, Math.round((wa.height - Math.min(840, wa.height)) / 2)),
    minWidth: 720, minHeight: 520,
    title: 'Verse Finder',
    backgroundColor: '#EEF0F5',
    show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  lockDown(operatorWin);
  operatorWin.once('ready-to-show', () => operatorWin.show());
  operatorWin.webContents.on('did-finish-load', notifyScreens);
  operatorWin.loadFile(path.join(ROOT, 'src', 'index.html'));
  operatorWin.on('leave-full-screen', () => sendToOperator('left-fullscreen'));
  operatorWin.on('closed', () => {
    operatorWin = null;
    closeProjector();
    app.quit();
  });
}

// ---------- projector window ----------
function projectorOpen() { return !!(projectorWin && !projectorWin.isDestroyed()); }

function openProjector() {
  const d = pickProjectorDisplay();
  if (!d) return false;                       // one screen: operator falls back to in-window full screen
  if (projectorOpen()) {
    if (projectorDisplayId === d.id) return true;
    closeProjector();                         // moving to a different screen
  }
  const b = d.bounds;
  projectorDisplayId = d.id;
  projectorWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, show: false, backgroundColor: '#000000',
    resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: true, skipTaskbar: !isMac, autoHideMenuBar: true,
    title: 'Verse Finder – Projector',
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  lockDown(projectorWin);
  projectorWin.setMenuBarVisibility(false);
  projectorWin.once('ready-to-show', () => {
    if (!projectorOpen()) return;
    projectorWin.setBounds(b);
    if (isMac) {
      // Cover the menu bar on the projector without creating a new fullscreen Space
      // (native fullscreen can black out the laptop screen on some Mac setups).
      projectorWin.setAlwaysOnTop(true, 'screen-saver');
      projectorWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      projectorWin.setFullScreen(true);
    }
    projectorWin.showInactive();              // keep keyboard focus on the operator window
    if (operatorWin && !operatorWin.isDestroyed() && !isMac) operatorWin.focus();
  });
  projectorWin.webContents.on('did-finish-load', () => {
    if (lastSlide) projectorWin.webContents.send('slide', lastSlide);
  });
  projectorWin.loadFile(path.join(ROOT, 'src', 'projector.html'));
  projectorWin.on('closed', () => {
    projectorWin = null; projectorDisplayId = null;
    notifyScreens();
  });
  notifyScreens();
  return true;
}

function closeProjector() {
  if (projectorOpen()) projectorWin.close();
}

ipcMain.handle('projector:open', () => openProjector());
// The operator asks once it has loaded, so it never misses the first 'screens' message.
ipcMain.handle('screens:get', () => screensInfo());
ipcMain.on('projector:close', () => closeProjector());
// Single-screen fallback: the operator window itself goes full screen and shows the stage.
ipcMain.on('operator:fullscreen', (_e, on) => {
  if (operatorWin && !operatorWin.isDestroyed() && operatorWin.isFullScreen() !== !!on) operatorWin.setFullScreen(!!on);
});
ipcMain.on('slide', (_e, payload) => {
  lastSlide = payload;
  if (projectorOpen()) projectorWin.webContents.send('slide', payload);
});
// Keys pressed while the projector window has focus are handled by the operator.
ipcMain.on('projector:key', (_e, key) => {
  if (key && key.key === 'Escape') { closeProjector(); return; }
  sendToOperator('remote-key', key);
});

function watchDisplays() {
  screen.on('display-removed', (_e, d) => {
    if (projectorOpen() && d.id === projectorDisplayId) {
      closeProjector();
      sendToOperator('toast', 'Projector disconnected.');
    }
    if (preferredDisplayId === d.id) preferredDisplayId = null;
    notifyScreens();
  });
  screen.on('display-added', () => {
    notifyScreens();
    sendToOperator('display-added', screensInfo());
  });
  screen.on('display-metrics-changed', (_e, d) => {
    if (projectorOpen() && d.id === projectorDisplayId && !projectorWin.isFullScreen()) projectorWin.setBounds(d.bounds);
    notifyScreens();
  });
}

// ---------- global shortcuts ----------
function registerShortcuts() {
  shortcutFailures = [];
  for (const s of GLOBAL_SHORTCUTS) {
    let ok = false;
    try { ok = globalShortcut.register(s.accel, () => sendToOperator('command', s.command)); } catch (e) { ok = false; }
    if (!ok) shortcutFailures.push(s.accel);
  }
}

// ---------- menu ----------
function buildMenu() {
  const send = cmd => () => sendToOperator('command', cmd);
  const accelFor = cmd => (GLOBAL_SHORTCUTS.find(s => s.command === cmd) || {}).accel;
  const ext = externalDisplays();
  const screenItems = [
    { label: 'Automatic', type: 'radio', checked: preferredDisplayId === null, click: () => { preferredDisplayId = null; if (projectorOpen()) openProjector(); notifyScreens(); } },
    ...ext.map(d => ({
      label: displayName(d), type: 'radio', checked: preferredDisplayId === d.id,
      click: () => { preferredDisplayId = d.id; if (projectorOpen()) openProjector(); notifyScreens(); },
    })),
  ];
  if (!ext.length) screenItems.push({ label: 'No second screen connected', enabled: false });

  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [isMac ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' },
    {
      label: 'Present',
      submenu: [
        { label: projectorOpen() ? 'Stop Presenting' : 'Present', click: send(projectorOpen() ? 'stop' : 'present') },
        { type: 'separator' },
        { label: 'Next Verse', accelerator: accelFor('next'), registerAccelerator: false, click: send('next') },
        { label: 'Previous Verse', accelerator: accelFor('prev'), registerAccelerator: false, click: send('prev') },
        { label: 'Next Chapter', accelerator: accelFor('nextChapter'), registerAccelerator: false, click: send('nextChapter') },
        { label: 'Previous Chapter', accelerator: accelFor('prevChapter'), registerAccelerator: false, click: send('prevChapter') },
        { label: 'Blank Screen', accelerator: accelFor('blank'), registerAccelerator: false, click: send('blank') },
        { type: 'separator' },
        { label: 'Projector Screen', submenu: screenItems },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- hardening ----------
function lockDown(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());
}

// ---------- lifecycle ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (operatorWin) { if (operatorWin.isMinimized()) operatorWin.restore(); operatorWin.focus(); }
  });
  app.whenReady().then(() => {
    registerShortcuts();
    buildMenu();
    watchDisplays();
    createOperator();
  });
  app.on('activate', () => { if (!operatorWin) createOperator(); });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => globalShortcut.unregisterAll());
}
