'use strict';
/*
 * Songs and Slides tabs. Both are lists of saved items whose words are split into slides
 * at blank lines (see shared/library.js). One panel instance per kind.
 *
 * host: { library, saveLibrary(), show(ref), changed(), projecting(), isLive(ref), toast(msg),
 *         editor, canSaveFile, saveFile(name, text) }
 * A slide reference is { id, i }: item id and slide index.
 */
window.createLibraryPanel = function createLibraryPanel(opts) {
  const { kind, top, list, host } = opts;
  const L = window.VerseLibrary;
  const words = kind === 'song'
    ? { one: 'song', New: 'New song', find: 'Find a song by title or words', all: 'All songs',
        empty: '<b>No songs yet.</b> Click New song, type the title and paste the words. Leave an empty line between verses: each verse becomes one slide.',
        none: 'No song matches. Try a line from the words, or click New song.' }
    : { one: 'slide set', New: 'New slides', find: 'Find slides by title or words', all: 'All slides',
        empty: '<b>No slides yet.</b> Use slides for announcements, a welcome message or the list of names for testimonies. Click New slides and type the words. Leave an empty line where a new slide should start.',
        none: 'Nothing matches. Click New slides to make some.' };
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  top.innerHTML = `
    <input class="bigq" id="${kind}-q" autocomplete="off" spellcheck="false" placeholder="${words.find}" aria-label="${words.find}">
    <div class="status" id="${kind}-status"></div>
    <div class="libbar">
      <button class="btn primary" type="button" data-act="new">${words.New}</button>
      <button class="btn" type="button" data-act="import" title="${kind === 'song' ? 'Add songs from SongSelect (.txt or .usr) or a Verse Finder file' : 'Add slides from a Verse Finder file'}">Import</button>
      ${host.canSaveFile ? '<button class="btn" type="button" data-act="export" title="Save every song and slide set to a file, to copy to another computer">Export all</button>' : ''}
      <input type="file" accept=".json,.txt,.usr,application/json,text/plain" multiple hidden>
    </div>`;
  const input = top.querySelector('.bigq');
  const statusEl = top.querySelector('.status');
  const fileIn = top.querySelector('input[type=file]');

  let mode = 'items', results = [], selIdx = 0, openId = null, secIdx = 0;

  // The church's own songs, plus the built-in hymn book (a hymn the church has its own copy of is hidden).
  const own = () => host.library.items;
  const items = () => {
    const b = kind === 'song' ? (host.builtins || []) : [];
    if (!b.length) return own();
    const mine = new Set(own().filter(it => it.kind === 'song').map(it => it.title.toLowerCase()));
    return own().concat(b.filter(h => !mine.has(h.title.toLowerCase())));
  };
  const getItem = id => own().find(it => it.id === id) || (host.builtins || []).find(it => it.id === id) || null;
  const sectionsOf = it => (it ? L.parseSections(it.words) : []);

  function current() {
    if (mode !== 'open') return null;
    const it = getItem(openId);
    const n = sectionsOf(it).length;
    return n ? { id: openId, i: Math.min(secIdx, n - 1) } : null;
  }

  function search() {
    results = L.searchItems(items(), input.value, kind);
    selIdx = Math.min(selIdx, Math.max(0, results.length - 1));
  }

  function render(scroll) {
    if (mode === 'open' && !getItem(openId)) mode = 'items';
    if (mode === 'items') {
      search();
      const total = own().filter(it => it.kind === kind).length;
      const hymns = items().filter(it => it.builtin).length;
      statusEl.textContent = input.value.trim() ? `${results.length} found`
        : `${total} ${words.one}${total === 1 ? '' : 's'}` + (hymns ? ` and ${hymns} hymns in the hymn book` : '');
      if (!results.length) { list.innerHTML = `<div class="empty">${total ? words.none : words.empty}</div>`; return; }
      list.innerHTML = results.map((it, i) =>
        `<button class="row${i === selIdx ? ' sel' : ''}" data-i="${i}"><span><span class="vref">${esc(it.title)}</span>${esc(L.firstLine(it))}${it.credit || it.builtin ? `<span class="meta">${it.builtin ? 'Hymn book' + (it.credit ? ' · ' : '') : ''}${esc(it.credit)}</span>` : ''}</span></button>`).join('');
    } else {
      const it = getItem(openId), secs = sectionsOf(it);
      statusEl.textContent = `${it.title} · ${secs.length} slide${secs.length === 1 ? '' : 's'}`;
      let html = `<div class="libhead"><button class="btn sm" type="button" data-act="back">‹ ${words.all}</button><strong>${esc(it.title)}</strong><button class="btn sm" type="button" data-act="edit">Edit</button></div>`;
      if (!secs.length) html += `<div class="empty">This ${words.one} has no words yet. Click Edit to add them.</div>`;
      secs.forEach((s, i) => {
        const label = L.sectionLabel(secs, i);
        html += `<button class="row${i === secIdx ? ' sel' : ''}" data-s="${i}"><span class="vn${label.length > 3 ? ' lbl' : ''}">${esc(label)}</span><span class="lyr">${esc(s.text)}</span></button>`;
      });
      list.innerHTML = html;
    }
    if (scroll === 'top') list.scrollTop = 0;
    else scrollSel();
  }
  function scrollSel() {
    const el = list.querySelector('.row.sel'); if (!el) return;
    const lr = list.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (list.scrollHeight > list.clientHeight) { if (er.top < lr.top + 50 || er.bottom > lr.bottom) list.scrollTop += er.top - lr.top - 70; }
    else el.scrollIntoView({ block: 'nearest' });
  }

  function openItem(id, i = 0) {
    mode = 'open'; openId = id; secIdx = i;
    render('top'); scrollSel(); host.changed();
  }
  function back() {
    mode = 'items';
    const idx = results.findIndex(it => it.id === openId);
    render(); if (idx >= 0) { selIdx = idx; render(); }
    host.changed();
  }
  // Called by the app for Next / Previous and the global shortcuts.
  function select(ref) {
    if (mode !== 'open' || openId !== ref.id) { mode = 'open'; openId = ref.id; }
    secIdx = ref.i;
    render(); host.changed();
  }

  function move(d) {
    if (mode === 'open') {
      const n = sectionsOf(getItem(openId)).length; if (!n) return;
      secIdx = Math.min(n - 1, Math.max(0, secIdx + d));
    } else {
      if (!results.length) return;
      selIdx = Math.min(results.length - 1, Math.max(0, selIdx + d));
    }
    render(); host.changed();
  }

  input.addEventListener('input', () => { mode = 'items'; selIdx = 0; render('top'); host.changed(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { move(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { move(-1); e.preventDefault(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'open') host.show();
      else if (results[selIdx]) openItem(results[selIdx].id);
    } else if (e.key === 'Escape') {
      if (mode === 'open') back(); else { input.value = ''; render('top'); }
      e.preventDefault();
    } else if (host.projecting() && (e.key === 'PageDown' || e.key === 'PageUp')) { host.step(e.key === 'PageDown' ? 1 : -1); e.preventDefault(); }
  });

  list.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) { if (act.dataset.act === 'back') back(); else if (act.dataset.act === 'edit') edit(getItem(openId)); return; }
    const row = e.target.closest('.row'); if (!row) return;
    if (row.dataset.i != null) { selIdx = +row.dataset.i; openItem(results[selIdx].id); return; }
    secIdx = +row.dataset.s; render(); host.changed();
    if (e.detail === 2) host.show();                     // a single click only previews
  });

  top.addEventListener('click', e => {
    const act = e.target.closest('[data-act]'); if (!act) return;
    if (act.dataset.act === 'new') edit(null);
    else if (act.dataset.act === 'import') fileIn.click();
    else if (act.dataset.act === 'export') exportAll();
  });

  function edit(item) {
    host.editor.open({
      kind, item,
      onSave(data) {
        const now = Date.now();
        let it;
        if (item && !item.builtin) { it = getItem(item.id); Object.assign(it, data, { updated: now }); }
        else { it = { id: L.newId(), kind, ...data, updated: now }; own().push(it); }
        host.saveLibrary();
        input.value = '';
        const n = sectionsOf(it).length;
        openItem(it.id, Math.min(secIdx, Math.max(0, n - 1)));
        if (host.isLive({ id: it.id })) host.repaintLive();
        host.toast(`Saved ${it.title}.`);
      },
      onDelete() {
        const i = own().findIndex(x => x.id === item.id);
        if (i >= 0) own().splice(i, 1);
        host.saveLibrary();
        host.removed(item.id);
        mode = 'items'; render('top'); host.changed();
        host.toast(`Deleted ${item.title}.`);
      },
    });
  }

  async function exportAll() {
    const text = JSON.stringify({ app: 'Verse Finder', version: 1, items: own() }, null, 2);
    try {
      const saved = await host.saveFile('Verse Finder songs and slides.json', text);
      if (saved) host.toast(`Saved ${own().length} songs and slides to ${saved}.`);
    } catch (e) { host.toast('Could not save the file.'); }
  }

  // Verse Finder exports (.json) and SongSelect downloads (.txt lyrics or .usr), several at once.
  fileIn.addEventListener('change', async () => {
    const files = Array.from(fileIn.files || []); fileIn.value = '';
    if (!files.length) return;
    const incoming = [], problems = [];
    for (const f of files) {
      try { incoming.push(...L.importFile(f.name, await f.text())); }
      catch (e) { problems.push(e.message); }
    }
    if (incoming.length) {
      const { items: merged, added, replaced } = L.mergeItems(own(), incoming);
      host.library.items = merged;
      host.saveLibrary();
      host.refreshAll();
      if (incoming.length === 1 && files.length === 1) { const it = merged.find(x => x.kind === incoming[0].kind && x.title.toLowerCase() === incoming[0].title.toLowerCase()); if (it && it.kind === kind) openItem(it.id); }
      host.toast(`Added ${added}, updated ${replaced}.${problems.length ? ' Skipped: ' + problems.join(' ') : ''}`);
    } else host.toast(problems.join(' ') || 'Nothing to import in that file.');
  });

  render('top');

  return {
    kind, input, current, select, render, refresh: () => render(),
    hasItem: id => !!getItem(id),
    sectionCount: id => sectionsOf(getItem(id)).length,
  };
};

/* ---------- the song / slides editor (one shared dialog) ---------- */
window.createEditor = function createEditor(api) {
  api = api || {};
  const L = window.VerseLibrary;
  const $ = id => document.getElementById(id);
  const root = $('editor'), form = $('editorForm');
  const title = $('edTitle'), credit = $('edCredit'), wordsEl = $('edWords'), show = $('edShowTitle');
  const count = $('edCount'), err = $('edErr'), del = $('edDelete');
  let cur = null, armed = false, lastFocus = null;

  // "Find the words online": opens a web search (or SongSelect) for the title in the browser.
  const findWrap = $('edFind'), webLink = $('edWeb'), ssLink = $('edSongSelect');
  function updateLinks() {
    const t = title.value.trim();
    webLink.href = 'https://www.google.com/search?q=' + encodeURIComponent((t || 'hymn') + ' lyrics');
    ssLink.href = 'https://songselect.ccli.com/search/results?search=' + encodeURIComponent(t);
  }
  title.addEventListener('input', updateLinks);

  // Desktop: a lyrics search window, and a button that pulls in the words highlighted there.
  if (api.canBrowse) {
    $('edBrowse').hidden = false;
    $('edLinks').hidden = true;
    $('edSearch').addEventListener('click', () => {
      const t = title.value.trim();
      if (!t) { err.textContent = 'Type the song title first, so the search knows what to look for.'; title.focus(); return; }
      err.textContent = '';
      api.openLyricsSearch(t);
    });
    $('edUse').addEventListener('click', async () => {
      const r = await api.getLyricsSelection();
      if (r.error === 'closed') { err.textContent = 'Click Search lyrics first. The words come from that window.'; return; }
      const words = L.cleanLyrics(r.text || '');
      if (!words) { err.textContent = 'Nothing is highlighted yet. In the lyrics window, drag over the words with your mouse, then click Use highlighted words again.'; return; }
      err.textContent = '';
      wordsEl.value = words;
      updateCount();
      wordsEl.focus(); wordsEl.setSelectionRange(0, 0); wordsEl.scrollTop = 0;
    });
  }

  function updateCount() {
    const n = L.parseSections(wordsEl.value).length;
    count.textContent = n ? `${n} slide${n === 1 ? '' : 's'}` : '';
  }

  function open(o) {
    cur = o; armed = false; lastFocus = document.activeElement;
    const isSong = o.kind === 'song';
    $('edHead').textContent = o.item ? `Edit ${o.item.title}` : isSong ? 'New song' : 'New slides';
    title.placeholder = isSong ? 'Amazing Grace' : 'Testimonies';
    $('edCreditWrap').hidden = !isSong;
    findWrap.hidden = !isSong;
    $('edHelp').textContent = isSong
      ? 'Leave an empty line between verses. Each part becomes one slide. A first line like Chorus or Verse 2 names the part without showing it on screen.'
      : 'Leave an empty line where a new slide should start. For a list of names, put one name on each line.';
    wordsEl.placeholder = isSong ? 'Verse 1\nFirst line of the song\nSecond line\n\nChorus\nChorus words' : 'Testimonies\n\nSister Ada\nBrother Tunde\nDeacon Samuel';
    title.value = o.item ? o.item.title : '';
    credit.value = o.item ? o.item.credit || '' : '';
    wordsEl.value = o.item ? o.item.words : '';
    show.checked = o.item ? !!o.item.showTitle : isSong;
    err.textContent = '';
    del.hidden = !o.item || !!o.item.builtin; del.classList.remove('arm'); del.textContent = 'Delete';
    updateCount(); updateLinks();
    root.hidden = false;
    (o.item ? wordsEl : title).focus();
  }
  function close() {
    root.hidden = true; cur = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  wordsEl.addEventListener('input', updateCount);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const t = title.value.trim();
    if (!t) { err.textContent = 'Give it a title so you can find it later.'; title.focus(); return; }
    if (!L.parseSections(wordsEl.value).length) { err.textContent = 'Type or paste the words first.'; wordsEl.focus(); return; }
    const o = cur; close();
    o.onSave({ title: t, credit: credit.value.trim(), words: wordsEl.value.replace(/\r\n?/g, '\n'), showTitle: show.checked });
  });
  $('edCancel').addEventListener('click', close);
  del.addEventListener('click', () => {
    if (!armed) { armed = true; del.classList.add('arm'); del.textContent = 'Click again to delete'; return; }
    const o = cur; close(); o.onDelete();
  });
  root.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  root.addEventListener('mousedown', e => { if (e.target === root) close(); });

  return { open, close, isOpen: () => !root.hidden };
};
