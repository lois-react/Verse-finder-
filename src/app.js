'use strict';
/*
 * Verse Finder – operator window.
 * Ported from the original single-file verse-finder.html. The Bible text now arrives
 * once from the main process; presenting goes to the projector window when a second
 * screen is connected, otherwise to the full-screen stage in this window.
 */
(async function () {
  const api = window.verseApp;
  const $ = id => document.getElementById(id);

  // ---------- Bible: loaded once at startup ----------
  const { createBible, same } = window.VerseBible;
  const bible = createBible(JSON.parse(await api.getBible()));
  const { BIBLE, NAMES, parseRef, searchWords, searchTerms, label, slideData, MAX_RESULTS } = bible;

  const esc = s => s.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // ---------- settings ----------
  function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  let look = load('vf-look', 'night');
  if (!['night', 'black', 'paper'].includes(look)) look = 'night';
  let recents = load('vf-recents', []);
  let blank = false;

  // ---------- state ----------
  const q = $('q'), list = $('list'), statusEl = $('status');
  let mode = 'empty', chapterRef = null, results = [], selIdx = 0, sel = null, live = null;
  let stageOpen = false;                 // single-screen full-screen stage in this window
  let screens = { external: false, name: null, projectorOpen: false, shortcuts: [] };

  const projectorOpen = () => screens.projectorOpen;
  const projecting = () => stageOpen || projectorOpen();
  const current = () => sel;

  function refresh() {
    const text = q.value.trim();
    statusEl.classList.remove('err');
    if (!text) { mode = 'empty'; sel = null; renderList(); renderChips(); paintPreview(); statusEl.textContent = ''; return; }
    $('chips').innerHTML = '';
    const forceSearch = /^["“]/.test(text);
    const r = forceSearch ? null : parseRef(text, chapterRef);
    if (r && r.err) { mode = 'error'; sel = null; statusEl.textContent = r.err; statusEl.classList.add('err'); list.innerHTML = ''; paintPreview(); return; }
    if (r) {
      mode = 'ref'; chapterRef = { b: r.b, c: r.c };
      sel = { b: r.b, c: r.c, v1: r.v1, v2: r.v2 };
      statusEl.textContent = r.chapterOnly ? `${NAMES[r.b]} ${r.c}` : label(sel);
      renderList(r.chapterOnly ? 'top' : 'sel');
    } else {
      if (text.replace(/["“”]/g, '').length < 3) { mode = 'error'; sel = null; list.innerHTML = ''; statusEl.textContent = 'Keep typing…'; paintPreview(); return; }
      mode = 'search'; results = searchWords(text); selIdx = 0; sel = results[0] || null;
      statusEl.textContent = results.length ? `${results.length >= MAX_RESULTS ? MAX_RESULTS + '+' : results.length} verse${results.length === 1 ? '' : 's'} with those words` : 'No verse matches those words. Try a reference like rom 8 28.';
      renderList('top');
    }
    paintPreview();
  }

  function renderList(scroll) {
    if (mode === 'empty') {
      list.innerHTML = `<div class="empty"><b>Type a reference and press Enter.</b> Short forms work: jn 3 16, ps 23, 1 cor 13 4-7, rev 21:4.
        Type words instead to search the text, for example living water. Start with a quote mark to force a word search.
        <div class="keys"><kbd>Enter</kbd><span>Show the verse</span><kbd>17</kbd><span>Type just a number for that verse in the same chapter, or 5:3 for another chapter in the same book</span><kbd>Shift ← →</kbd><span>Previous or next chapter while presenting</span><kbd>↑ ↓</kbd><span>Pick another verse</span><kbd>B</kbd><span>Blank the screen while presenting</span><kbd>← →</kbd><span>Previous or next verse while presenting</span><kbd>Esc</kbd><span>Clear the box, or stop presenting</span>${globalKeysHTML()}</div></div>`;
      return;
    }
    let html = '';
    if (mode === 'ref') {
      const vs = BIBLE[chapterRef.b][1][chapterRef.c - 1];
      vs.forEach((t, i) => {
        const v = i + 1, on = sel && v >= sel.v1 && v <= sel.v2;
        html += `<button class="row${on ? ' sel' : ''}" data-v="${v}"><span class="vn">${v}</span><span>${esc(t)}</span></button>`;
      });
    } else if (mode === 'search') {
      const terms = searchTerms(q.value).map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const re = terms.length ? new RegExp('(' + terms.join('|') + ')', 'gi') : null;
      results.forEach((r, i) => {
        const t = esc(BIBLE[r.b][1][r.c - 1][r.v1 - 1]);
        html += `<button class="row${i === selIdx ? ' sel' : ''}" data-i="${i}"><span><span class="vref">${label(r)}</span>${re ? t.replace(re, '<mark>$1</mark>') : t}</span></button>`;
      });
    }
    list.innerHTML = html;
    if (scroll === 'top') list.scrollTop = 0;
    else if (scroll === 'sel') scrollSel();
  }
  function scrollSel() {
    const el = list.querySelector('.row.sel');
    if (!el) return;
    const lr = list.getBoundingClientRect(), er = el.getBoundingClientRect();
    if (list.scrollHeight > list.clientHeight) { if (er.top < lr.top || er.bottom > lr.bottom) list.scrollTop += er.top - lr.top - 60; }
    else el.scrollIntoView({ block: 'nearest' });
  }
  function markSel() {
    list.querySelectorAll('.row').forEach(row => {
      let on;
      if (mode === 'ref') { const v = +row.dataset.v; on = sel && v >= sel.v1 && v <= sel.v2; }
      else on = +row.dataset.i === selIdx;
      row.classList.toggle('sel', !!on);
    });
    scrollSel(); paintPreview();
  }

  list.addEventListener('click', e => {
    const row = e.target.closest('.row'); if (!row) return;
    if (mode === 'ref') {
      const v = +row.dataset.v;
      if (e.shiftKey && sel) { sel = (v > sel.v1) ? { ...sel, v2: v } : { ...sel, v1: v }; }
      else sel = { b: chapterRef.b, c: chapterRef.c, v1: v, v2: v };
      statusEl.textContent = label(sel);
    } else { selIdx = +row.dataset.i; sel = results[selIdx]; }
    markSel();
    if (!e.shiftKey && (projecting() || e.detail === 2)) show();
  });

  function move(d) {
    if (mode === 'ref' && sel) {
      const n = BIBLE[sel.b][1][sel.c - 1].length;
      const v = Math.min(n, Math.max(1, (d > 0 ? sel.v2 : sel.v1) + d));
      sel = { ...sel, v1: v, v2: v }; statusEl.textContent = label(sel); markSel();
    } else if (mode === 'search' && results.length) {
      selIdx = Math.min(results.length - 1, Math.max(0, selIdx + d)); sel = results[selIdx]; markSel();
    }
  }

  // ---------- slides ----------
  function paintPreview() {
    VerseSlide.render($('preview'), slideData(current()), { look, idle: 'Your verse will appear here' });
    $('liveTag').classList.toggle('show', !!(projecting() && live && same(live, current()) && !blank));
    $('blankBtn').classList.toggle('on', blank);
    document.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', s.dataset.look === look));
  }
  function paintLive() {
    const data = slideData(live);
    if (stageOpen) VerseSlide.render($('stageSlide'), data, { look, blank });
    api.sendSlide({ data, look, blank });   // projector window (main keeps the latest for when it opens)
    paintPreview();
  }

  function show(r = current()) {
    if (!r) return;
    live = { ...r }; blank = false;
    const k = label(r); recents = [k, ...recents.filter(x => x !== k)].slice(0, 8); save('vf-recents', recents);
    if (!projecting()) startPresenting();
    paintLive();
  }

  function goTo(nr) {
    if (!nr) return;
    q.value = label(nr); refresh();
    if (projecting()) show(nr);
  }
  function step(d) {
    const r = (projecting() && live) ? live : current(); if (!r) return;
    goTo(bible.stepVerse(r, d));
  }
  function stepChapter(d) {
    const r = (projecting() && live) ? live : (current() || chapterRef); if (!r) return;
    goTo(bible.stepChapter(r, d));
  }

  // ---------- presenting ----------
  // Two screens: projector window on the external display. One screen: full-screen stage here.
  async function startPresenting() {
    if (screens.external) {
      screens.projectorOpen = true;          // optimistic; confirmed by the next 'screens' message
      updateScreens();
      const ok = await api.openProjector();
      if (ok) { paintLive(); return; }
      screens.projectorOpen = false; updateScreens();
    }
    openStage();
  }
  function stopPresenting() {
    if (stageOpen) closeStage();
    if (projectorOpen()) api.closeProjector();
  }

  const stage = $('stage');
  let helpTimer;
  function openStage() {
    if (stageOpen) return;
    stageOpen = true; stage.hidden = false;
    const h = $('shelp'); h.classList.remove('gone'); clearTimeout(helpTimer); helpTimer = setTimeout(() => h.classList.add('gone'), 3500);
    api.setFullScreen(true);
    q.blur(); paintLive(); updateScreens();
  }
  function closeStage() {
    if (!stageOpen) return;
    stageOpen = false; stage.hidden = true; closeQuick();
    api.setFullScreen(false);
    paintPreview(); updateScreens(); q.focus(); q.select();
  }
  api.onLeftFullScreen(() => { if (stageOpen) closeStage(); });

  const qbar = $('qbar'), qin = $('qin'), qhint = $('qhint');
  let quickOpen = false;
  function openQuick(ch) { $('shelp').classList.add('gone'); quickOpen = true; qbar.hidden = false; qin.value = ch || ''; qin.focus(); onQuickInput(); }
  const qctx = () => live || chapterRef;
  function commitQuick() {
    const r = parseRef(qin.value, qctx());
    if (r && !r.err) { const nr = { b: r.b, c: r.c, v1: r.v1, v2: r.v2 }; q.value = label(nr); refresh(); show(nr); closeQuick(); }
  }
  function onQuickInput() {
    quickHint();
    const v = qin.value.trim(), ctx = qctx();
    if (/^\d+$/.test(v) && ctx) { const n = BIBLE[ctx.b][1][ctx.c - 1].length; if (+v * 10 > n && +v <= n) commitQuick(); }
  }
  function closeQuick() { quickOpen = false; qbar.hidden = true; qin.blur(); }
  function quickHint() { const r = parseRef(qin.value, qctx()); qhint.textContent = !qin.value.trim() ? '' : r ? (r.err || label(r)) : 'Type a reference'; }
  qin.addEventListener('input', onQuickInput);
  qin.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { closeQuick(); e.preventDefault(); }
    else if (e.key === 'Enter') { commitQuick(); e.preventDefault(); }
  });

  function toggleBlank() { blank = !blank; paintLive(); }

  // Presenting keys. Returns true when the key was used.
  function stageKey(k, shift, fromProjector) {
    if (shift && (k === 'ArrowRight' || k === 'ArrowLeft')) { stepChapter(k === 'ArrowRight' ? 1 : -1); return true; }
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k)) { step(1); return true; }
    if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) { step(-1); return true; }
    if (k === 'b' || k === 'B' || k === '.') { toggleBlank(); return true; }
    if (k === 'Escape') { if (!fromProjector) closeStage(); return true; }
    if (!fromProjector && k.length === 1 && /[a-z0-9]/i.test(k)) { openQuick(k); return true; }
    return false;
  }

  // Keys pressed while the projector window has focus.
  api.onRemoteKey(({ key, shift }) => stageKey(key, shift, true));

  // Global shortcuts and the Present menu.
  api.onCommand(cmd => {
    switch (cmd) {
      case 'next': step(1); break;
      case 'prev': step(-1); break;
      case 'nextChapter': stepChapter(1); break;
      case 'prevChapter': stepChapter(-1); break;
      case 'blank': toggleBlank(); break;
      case 'present': if (!projecting()) present(); break;
      case 'stop': stopPresenting(); break;
    }
  });

  // ---------- screens ----------
  function updateScreens() {
    const info = $('screenInfo');
    info.classList.toggle('ext', screens.external);
    info.classList.toggle('onair', projecting());
    if (screens.external) {
      info.textContent = `Projector: ${screens.name || 'second screen'}`;
      info.title = 'Present opens full screen on this display. Choose another in Present › Projector Screen.';
    } else {
      info.textContent = 'One screen';
      info.title = 'No second screen found. Present fills this screen; Esc returns here.';
    }
    $('presentBtn').textContent = projecting() ? 'Stop presenting' : 'Present';
    paintPreview();
  }
  api.onScreens(info => {
    const was = screens.projectorOpen;
    screens = info;
    updateScreens();
    if (info.projectorOpen && !was) paintLive();
    renderGlobalHint();
  });
  // A projector plugged in while presenting on one screen: move the verse over to it.
  api.onDisplayAdded(info => {
    screens = info;
    if (stageOpen) { closeStage(); startPresenting(); toast(`Presenting on ${info.name || 'the second screen'} now.`); }
    else if (info.external) toast(`Second screen found: ${info.name}. Present will use it.`);
    updateScreens();
  });
  api.onToast(toast);

  // ---------- global shortcut hint ----------
  const isMac = api.platform === 'darwin';
  const prettyAccel = a => isMac
    ? a.replace('Control+', '⌃').replace('Alt+', '⌥').replace('Shift+', '⇧').replace('Right', '→').replace('Left', '←')
    : a.replace('Control', 'Ctrl').replace('Right', '→').replace('Left', '←');
  function globalKeysHTML() {
    const ok = (screens.shortcuts || []).filter(s => s.ok);
    if (!ok.length) return '';
    return ok.map(s => `<kbd>${esc(prettyAccel(s.accel))}</kbd><span>${esc(s.label)}, from any app</span>`).join('');
  }
  function renderGlobalHint() {
    const sc = screens.shortcuts || [];
    const bad = sc.filter(s => !s.ok);
    const h = $('globalHint');
    const keyOf = cmd => { const s = sc.find(x => x.command === cmd && x.ok); return s ? prettyAccel(s.accel) : null; };
    const parts = [['next', 'next'], ['prev', 'previous'], ['blank', 'blank']].map(([c, w]) => keyOf(c) && `${keyOf(c)} ${w}`).filter(Boolean);
    h.textContent = (parts.length ? `From any app: ${parts.join(', ')}. Add Shift to change chapter.` : '')
      + (bad.length ? ` Not available (used by another app): ${bad.map(s => prettyAccel(s.accel)).join(', ')}.` : '');
    if (mode === 'empty') renderList();
  }

  // ---------- misc UI ----------
  function renderChips() {
    const c = $('chips');
    const items = recents.length ? recents : ['jn 3 16', 'ps 23', '1 cor 13 4-7', 'rom 8 28', 'isa 40 31'];
    c.innerHTML = items.map(x => `<button class="chip">${esc(x)}</button>`).join('');
  }
  $('chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; q.value = b.textContent; refresh(); q.focus(); });

  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4000); }

  q.addEventListener('input', refresh);
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { move(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { move(-1); e.preventDefault(); }
    else if (e.key === 'Enter') { show(); e.preventDefault(); }
    else if (e.key === 'Escape') { q.value = ''; refresh(); }
    // Presenter remotes send Page Down / Page Up.
    else if (projecting() && (e.key === 'PageDown' || e.key === 'PageUp')) { step(e.key === 'PageDown' ? 1 : -1); e.preventDefault(); }
  });
  document.addEventListener('keydown', e => {
    if (stageOpen) { if (!quickOpen && !e.metaKey && !e.ctrlKey && !e.altKey && stageKey(e.key, e.shiftKey, false)) e.preventDefault(); return; }
    if (document.activeElement === q || e.metaKey || e.ctrlKey || e.altKey) return;
    if (projecting() && (e.key === 'PageDown' || e.key === 'PageUp')) { step(e.key === 'PageDown' ? 1 : -1); e.preventDefault(); }
    else if (e.key.length === 1 && /[a-z0-9"]/i.test(e.key)) { q.focus(); }
    else if (e.key === 'Enter' && current()) { show(); e.preventDefault(); }
  });

  function present() {
    if (projecting()) { stopPresenting(); return; }
    if (!live && current()) live = { ...current() };
    startPresenting();
    paintLive();
  }
  $('presentBtn').onclick = present;
  $('showBtn').onclick = () => show();
  $('nextBtn').onclick = () => step(1);
  $('prevBtn').onclick = () => step(-1);
  $('blankBtn').onclick = toggleBlank;
  document.querySelectorAll('.sw').forEach(s => { s.onclick = () => { look = s.dataset.look; save('vf-look', look); paintLive(); }; });
  stage.addEventListener('click', e => { if (e.target.closest('.qbar')) return; step(1); });

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(paintLive, 80); });
  if (document.fonts) document.fonts.ready.then(paintLive);

  // Exposed for automated smoke tests only.
  window.__vf = { state: () => ({ live: live && label(live), sel: sel && label(sel), blank, stageOpen, screens, look }) };

  updateScreens();
  refresh(); q.focus();
})().catch(err => {
  const list = document.getElementById('list');
  if (list) list.innerHTML = '<div class="empty"><b>Verse Finder could not load the Bible text.</b> Please reinstall the app.</div>';
  console.error(err);
});
