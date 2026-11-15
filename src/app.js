'use strict';
/*
 * Verse Finder – operator window.
 * Tabs: Bible (reference parser + word search), Songs, Slides, Notes. A queue on the right
 * holds items to send live in order. Presenting goes to the projector window when a second
 * screen is connected, otherwise to the full-screen stage in this window.
 *
 * A "ref" is what can go on screen:
 *   Bible: { b, c, v1, v2 }        Songs / slides: { id, i }  (item id, slide index)
 */
(async function () {
  const api = window.verseApp;
  const $ = id => document.getElementById(id);
  const L = window.VerseLibrary;

  // ---------- data: Bible, songs, notes and queue, all loaded once at startup ----------
  const { createBible, same } = window.VerseBible;
  function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  // Bible versions: all share the KJV's book names and verse numbering, so a reference means
  // the same verse in every version. The chosen version loads first; others when picked.
  const OFFLINE = (api.getVersions && await api.getVersions()) || [{ code: 'kjv', short: 'KJV', name: 'King James Version' }];
  // Publisher versions (NKJV, NIV…) from API.Bible, if the church has added a key.
  const onlineToVersion = v => ({ code: 'api:' + v.id, id: v.id, short: v.short || v.name, name: v.name, online: true });
  let VERSIONS = OFFLINE.slice();
  if (api.online) { try { VERSIONS = OFFLINE.concat(((await api.online.status()).versions || []).map(onlineToVersion)); } catch (e) {} }
  let versionCode = load('vf-version', 'kjv');
  if (!VERSIONS.some(v => v.code === versionCode)) versionCode = 'kjv';
  const engines = new Map();
  async function engineFor(code) {
    if (!engines.has(code)) {
      const v = VERSIONS.find(x => x.code === code);
      if (!v) throw new Error('unknown version');
      if (v.online) {
        const kjv = await engineFor('kjv');
        engines.set(code, window.VerseOnline.createOnlineEngine(kjv, v, (id, ch) => api.online.chapter(id, ch), (b, c) => onChapterLoaded(code, b, c)));
      } else {
        engines.set(code, createBible(JSON.parse(await api.getBible(code)), { short: v.short }));
      }
    }
    return engines.get(code);
  }
  const [firstEngine, libStore, notesStore, queueStore, hymnData] = await Promise.all([
    engineFor(versionCode).catch(() => { versionCode = 'kjv'; return engineFor('kjv'); }),
    api.storeGet('library'), api.storeGet('notes'), api.storeGet('queue'),
    api.getHymns ? api.getHymns().catch(() => null) : null,
  ]);
  // Built-in hymn book (public domain, read-only). Editing one saves the church's own copy.
  const builtins = (hymnData && Array.isArray(hymnData.hymns) ? hymnData.hymns : []).map((h, i) => ({
    id: 'hymn-' + i, kind: 'song', title: h.title, credit: h.credit || '', words: h.words, showTitle: true, builtin: true, updated: 0,
  }));
  let bible, BIBLE, NAMES, parseRef, searchWords, searchTerms, label, slideData, MAX_RESULTS;
  function useEngine(e) { bible = e; ({ BIBLE, NAMES, parseRef, searchWords, searchTerms, label, slideData, MAX_RESULTS } = e); }
  useEngine(firstEngine);

  const library = libStore && Array.isArray(libStore.items) ? libStore : { items: L.sampleItems() };
  const notesData = notesStore && Array.isArray(notesStore.services) ? notesStore : { services: [], autolog: true };
  let queue = queueStore && Array.isArray(queueStore.items) ? queueStore.items.filter(x => x && x.ref) : [];

  const saver = (key, get) => { let t; return () => { clearTimeout(t); t = setTimeout(() => { Promise.resolve(api.storeSet(key, get())).catch(() => toast('Could not save. Check there is space on the computer.')); }, 250); }; };
  const saveLibrary = saver('library', () => library);
  const saveNotes = saver('notes', () => notesData);
  const saveQueue = saver('queue', () => ({ items: queue }));
  if (!libStore) saveLibrary();

  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  // ---------- refs ----------
  const isLib = r => !!(r && r.id != null);
  const getItem = id => library.items.find(it => it.id === id) || builtins.find(it => it.id === id) || null;
  const sectionsOf = id => { const it = getItem(id); return it ? L.parseSections(it.words) : []; };
  function dataOf(r) {
    if (!r) return null;
    if (!isLib(r)) return slideData(r);
    const it = getItem(r.id), s = sectionsOf(r.id)[r.i];
    if (!it || !s) return null;
    return { text: s.text, footer: it.showTitle ? it.title : '' };
  }
  function labelOf(r) {
    if (!r) return '';
    if (!isLib(r)) return label(r);
    const it = getItem(r.id); if (!it) return 'Deleted';
    const secs = sectionsOf(r.id);
    return secs.length > 1 ? `${it.title} · ${L.sectionLabel(secs, r.i)}` : it.title;
  }
  const sameRef = (a, b) => !!(a && b) && (isLib(a) ? isLib(b) && a.id === b.id && a.i === b.i : !isLib(b) && same(a, b));
  function stepRef(r, d) {
    if (!isLib(r)) return bible.stepVerse(r, d);
    const i = r.i + d;
    return i >= 0 && i < sectionsOf(r.id).length ? { id: r.id, i } : null;
  }
  const stepChapterRef = (r, d) => (isLib(r) ? stepRef(r, d) : bible.stepChapter(r, d));

  // ---------- settings ----------
  let look = load('vf-look', 'night');
  if (!['night', 'black', 'paper'].includes(look)) look = 'night';
  let recents = load('vf-recents', []);
  let blank = false;

  // ---------- state ----------
  const q = $('q'), list = $('list'), statusEl = $('status');
  let mode = 'empty', chapterRef = null, results = [], selIdx = 0, sel = null, live = null;
  let tab = 'bible';
  let stageOpen = false;                 // single-screen full-screen stage in this window
  let screens = { external: false, name: null, projectorOpen: false, shortcuts: [] };

  const projectorOpen = () => screens.projectorOpen;
  const projecting = () => stageOpen || projectorOpen();
  let songs, slides, notes, editor;
  const panelFor = r => (getItem(r.id) && getItem(r.id).kind === 'slides' ? slides : songs);
  function current() {
    if (tab === 'songs') return songs.current();
    if (tab === 'slides') return slides.current();
    if (tab === 'notes') return live;
    return sel;
  }

  // ---------- Bible tab ----------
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
      if (bible.retry) bible.retry(r.b, r.c);          // online version: start loading this chapter now
      sel = { b: r.b, c: r.c, v1: r.v1, v2: r.v2 };
      statusEl.textContent = r.chapterOnly ? `${NAMES[r.b]} ${r.c}` : label(sel);
      renderList(r.chapterOnly ? 'top' : 'sel');
    } else {
      if (text.replace(/["“”]/g, '').length < 3) { mode = 'error'; sel = null; list.innerHTML = ''; statusEl.textContent = 'Keep typing…'; paintPreview(); return; }
      mode = 'search'; results = searchWords(text); selIdx = 0; sel = results[0] || null;
      statusEl.textContent = results.length ? `${results.length >= MAX_RESULTS ? MAX_RESULTS + '+' : results.length} verse${results.length === 1 ? '' : 's'} with those words` : 'No verse matches those words. Try a reference like rom 8 28.';
      if (results.length && bible.searchNote) statusEl.textContent += ' · ' + bible.searchNote;
      renderList('top');
    }
    paintPreview();
  }

  function renderList(scroll) {
    if (mode === 'empty') {
      list.innerHTML = `<div class="empty"><b>Type a reference and press Enter.</b> Short forms work: jn 3 16, ps 23, 1 cor 13 4-7, rev 21:4.
        Type words instead to search the text, for example living water. Start with a quote mark to force a word search.
        <div class="keys"><kbd>Enter</kbd><span>Show the verse</span><kbd>17</kbd><span>Type just a number for that verse in the same chapter, or 5:3 for another chapter in the same book</span><kbd>Shift ← →</kbd><span>Previous or next chapter while presenting</span><kbd>↑ ↓</kbd><span>Pick another verse</span><kbd>Q</kbd><span>Add to the queue (also the + Queue button)</span><kbd>B</kbd><span>Blank the screen while presenting</span><kbd>← →</kbd><span>Previous or next verse while presenting</span><kbd>Esc</kbd><span>Clear the box, or stop presenting</span>${globalKeysHTML()}</div></div>`;
      return;
    }
    let html = '';
    if (mode === 'ref') {
      const vs = BIBLE[chapterRef.b][1][chapterRef.c - 1];
      vs.forEach((t, i) => {
        const v = i + 1, on = sel && v >= sel.v1 && v <= sel.v2;
        html += `<button class="row${on ? ' sel' : ''}" data-v="${v}"><span class="vn">${v}</span><span>${esc(t || bible.verseText(chapterRef.b, chapterRef.c, v))}</span></button>`;
      });
    } else if (mode === 'search') {
      const terms = searchTerms(q.value).map(w => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const re = terms.length ? new RegExp('(' + terms.join('|') + ')', 'gi') : null;
      results.forEach((r, i) => {
        const t = esc((bible.online ? engines.get('kjv').BIBLE : BIBLE)[r.b][1][r.c - 1][r.v1 - 1]);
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
    if (!e.shiftKey && e.detail === 2) show();          // a single click only previews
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
  const IDLE = { bible: 'Your verse will appear here', songs: 'Pick a song to see it here', slides: 'Pick a slide to see it here', notes: 'Nothing on screen yet' };
  function paintPreview() {
    VerseSlide.render($('preview'), dataOf(current()), { look, idle: IDLE[tab] });
    $('liveTag').classList.toggle('show', !!(projecting() && live && sameRef(live, current()) && !blank));
    $('blankBtn').classList.toggle('on', blank);
    document.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', s.dataset.look === look));
    renderQueue();
  }
  // The small "Live" screen on the laptop: exactly what the projector shows.
  function paintLiveMonitor(data = dataOf(live)) {
    const on = projecting();
    VerseSlide.render($('liveScreen'), on ? data : null, { look, blank, idle: on ? 'Nothing live yet' : 'Not presenting' });
    $('liveMonitor').classList.toggle('on', on && !blank && !!data);
    $('liveHint').textContent = !on ? 'not presenting' : blank ? 'blanked' : data ? 'on the projector now' : 'nothing on screen';
  }
  function paintLive() {
    const data = dataOf(live);
    if (stageOpen) VerseSlide.render($('stageSlide'), data, { look, blank });
    paintLiveMonitor(data);
    api.sendSlide({ data, look, blank });   // projector window (main keeps the latest for when it opens)
    paintPreview();
  }

  function logShown(r) {
    if (isLib(r)) {
      const it = getItem(r.id);
      if (it && it.kind === 'song') notes.logShown({ kind: 'song', id: it.id, text: it.title });
      return;
    }
    if (bible.online && bible.status(r.b, r.c) !== 'ok') { notes.logShown({ kind: 'verse', b: r.b, c: r.c, v1: r.v1, v2: r.v2, text: label(r) + ` (${bible.SHORT})`, detail: '', rangeLabel: x => label(x) + ` (${bible.SHORT})`, rangeText: () => '' }); return; }
    const verseText = x => { const parts = []; for (let v = x.v1; v <= x.v2; v++) parts.push(bible.verseText(x.b, x.c, v)); const t = parts.join(' '); return t.length > 400 ? t.slice(0, 397) + '…' : t; };
    const withTr = x => label(x) + (bible.SHORT === 'KJV' ? '' : ` (${bible.SHORT})`);
    notes.logShown({ kind: 'verse', b: r.b, c: r.c, v1: r.v1, v2: r.v2, text: withTr(r), detail: verseText(r), rangeLabel: withTr, rangeText: verseText });
  }

  function show(r = current()) {
    if (!r || !dataOf(r)) return;
    live = { ...r }; blank = false;
    if (!isLib(r) && bible.retry) bible.retry(r.b, r.c);
    if (!isLib(r)) { const k = label(r); recents = [k, ...recents.filter(x => x !== k)].slice(0, 8); save('vf-recents', recents); }
    logShown(live);
    if (!projecting()) startPresenting();
    paintLive();
  }

  function goTo(nr) {
    if (!nr) return;
    if (isLib(nr)) panelFor(nr).select(nr);
    else { q.value = label(nr); refresh(); }
    if (projecting()) show(nr);
  }
  function step(d) {
    const r = (projecting() && live) ? live : current(); if (!r) return;
    goTo(stepRef(r, d));
  }
  function stepChapter(d) {
    const r = (projecting() && live) ? live : (current() || chapterRef); if (!r) return;
    goTo(stepChapterRef(r, d));
  }

  // ---------- queue ----------
  // A running order: line things up, then click each one to put it on screen.
  function addToQueue(r = current()) {
    if (!r || !dataOf(r)) { toast('Pick a verse, song or slide first.'); return; }
    // A song is queued from its first slide, so it starts at the top when it goes live.
    const ref = isLib(r) ? { id: r.id, i: 0 } : { b: r.b, c: r.c, v1: r.v1, v2: r.v2 };
    queue.push({ qid: L.newId(), ref });
    saveQueue(); renderQueue();
    toast(`Added ${isLib(ref) ? getItem(ref.id).title : label(ref)} to the queue.`);
  }
  function queueLabel(ref) {
    if (!isLib(ref)) return label(ref);
    const it = getItem(ref.id);
    return it ? it.title : null;
  }
  function renderQueue() {
    const el = $('queueList');
    queue = queue.filter(x => !isLib(x.ref) || getItem(x.ref.id));
    $('queueClear').hidden = !queue.length;
    if (!queue.length) { el.innerHTML = '<li class="qempty">Line up verses, songs and slides here before the service. Pick one, then click + Queue (or press Q). Click an item to preview it, then ▶ Live to put it on the screen.</li>'; return; }
    el.innerHTML = queue.map((x, i) => {
      const onAir = live && (isLib(x.ref) ? isLib(live) && live.id === x.ref.id : sameRef(live, x.ref));
      const kind = isLib(x.ref) ? (getItem(x.ref.id).kind === 'slides' ? 'Slides' : 'Song') : 'Bible';
      return `<li class="qitem${onAir ? ' onair' : ''}" data-q="${x.qid}">
        <button class="qgo" type="button" title="Preview (double-click to go live)"><span class="qkind">${kind}</span>${esc(queueLabel(x.ref))}</button>
        <button class="btn sm qlive" type="button" data-qact="live" title="Put it on the screen">▶ Live</button>
        <button class="icon" type="button" data-qact="up" title="Move up" aria-label="Move up"${i ? '' : ' disabled'}>↑</button>
        <button class="icon" type="button" data-qact="down" title="Move down" aria-label="Move down"${i < queue.length - 1 ? '' : ' disabled'}>↓</button>
        <button class="icon" type="button" data-qact="del" title="Remove from queue" aria-label="Remove from queue">×</button>
      </li>`;
    }).join('');
  }
  $('queueList').addEventListener('click', e => {
    const li = e.target.closest('.qitem'); if (!li) return;
    const i = queue.findIndex(x => x.qid === li.dataset.q); if (i < 0) return;
    const act = e.target.closest('[data-qact]');
    const ref = queue[i].ref;
    // Open it in its own tab (so arrows and Next carry on from there) and preview it.
    const open = () => {
      if (isLib(ref)) { switchTab(getItem(ref.id).kind === 'slides' ? 'slides' : 'songs'); panelFor(ref).select(ref); }
      else { switchTab('bible'); q.value = label(ref); refresh(); }
    };
    if (act && act.dataset.qact === 'live') { open(); show(ref); return; }
    if (act) {
      const a = act.dataset.qact;
      if (a === 'del') queue.splice(i, 1);
      else if (a === 'up' && i > 0) [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]];
      else if (a === 'down' && i < queue.length - 1) [queue[i + 1], queue[i]] = [queue[i], queue[i + 1]];
      saveQueue(); renderQueue(); return;
    }
    open();
    if (e.detail === 2) show(ref);                     // double-click goes live; a single click previews
  });
  $('queueAdd').onclick = () => addToQueue();
  $('queueClear').onclick = () => { queue = []; saveQueue(); renderQueue(); };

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
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    paintLive(); updateScreens();
  }
  function closeStage() {
    if (!stageOpen) return;
    stageOpen = false; stage.hidden = true; closeQuick();
    api.setFullScreen(false);
    paintPreview(); updateScreens(); focusTab();
  }
  api.onLeftFullScreen(() => { if (stageOpen) closeStage(); });

  const qbar = $('qbar'), qin = $('qin'), qhint = $('qhint');
  let quickOpen = false;
  function openQuick(ch) { $('shelp').classList.add('gone'); quickOpen = true; qbar.hidden = false; qin.value = ch || ''; qin.focus(); onQuickInput(); }
  const qctx = () => (live && !isLib(live) ? live : chapterRef);
  // While a song or slide set is live, a number jumps to that slide.
  function quickLibTarget() {
    const v = qin.value.trim();
    if (!isLib(live) || !/^\d+$/.test(v)) return null;
    const n = sectionsOf(live.id).length, i = +v - 1;
    return i >= 0 && i < n ? { id: live.id, i } : { err: `This has ${n} slide${n === 1 ? '' : 's'}.` };
  }
  function commitQuick() {
    const lt = quickLibTarget();
    if (lt) { if (!lt.err) { goTo(lt); show(lt); closeQuick(); } return; }
    const r = parseRef(qin.value, qctx());
    if (r && !r.err) { const nr = { b: r.b, c: r.c, v1: r.v1, v2: r.v2 }; q.value = label(nr); refresh(); show(nr); closeQuick(); }
  }
  function onQuickInput() {
    quickHint();
    const v = qin.value.trim();
    if (!/^\d+$/.test(v)) return;
    const n = isLib(live) ? sectionsOf(live.id).length : (qctx() ? BIBLE[qctx().b][1][qctx().c - 1].length : 0);
    if (n && +v * 10 > n && +v <= n) commitQuick();
  }
  function closeQuick() { quickOpen = false; qbar.hidden = true; qin.blur(); }
  function quickHint() {
    if (!qin.value.trim()) { qhint.textContent = ''; return; }
    const lt = quickLibTarget();
    if (lt) { qhint.textContent = lt.err || labelOf(lt); return; }
    const r = parseRef(qin.value, qctx()); qhint.textContent = r ? (r.err || label(r)) : 'Type a reference';
  }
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
    paintPreview(); paintLiveMonitor();
  }
  function applyScreens(info) {
    if (!info) return;
    const was = screens.projectorOpen;
    screens = info;
    updateScreens();
    if (info.projectorOpen && !was) paintLive();
    renderGlobalHint();
  }
  api.onScreens(applyScreens);
  if (api.getScreens) api.getScreens().then(applyScreens).catch(() => {});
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

  // ---------- tabs ----------
  const TABS = ['bible', 'songs', 'slides', 'notes'];
  function focusTab() {
    const el = tab === 'bible' ? q : tab === 'songs' ? songs.input : tab === 'slides' ? slides.input : notes.input;
    el.focus();
    if (tab === 'bible') q.select();
  }
  function switchTab(t) {
    if (!TABS.includes(t)) return;
    tab = t;
    document.querySelectorAll('[data-tab]').forEach(el => { el.hidden = el.dataset.tab !== t; });
    document.querySelectorAll('.tab').forEach(b => { const on = b.dataset.go === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    $('showBtn').disabled = t === 'notes';
    save('vf-tab', t);
    paintPreview();
  }
  document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { switchTab(b.dataset.go); focusTab(); } });

  // ---------- misc UI ----------
  function renderChips() {
    const c = $('chips');
    const items = recents.length ? recents : ['jn 3 16', 'ps 23', '1 cor 13 4-7', 'rom 8 28', 'isa 40 31'];
    c.innerHTML = items.map(x => `<button class="chip">${esc(x)}</button>`).join('');
  }
  $('chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; q.value = b.textContent; refresh(); q.focus(); });

  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 4000); }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }

  q.addEventListener('input', refresh);
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { move(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { move(-1); e.preventDefault(); }
    else if (e.key === 'Enter') { show(); e.preventDefault(); }
    else if (e.key === 'Escape') { q.value = ''; refresh(); }
    // Presenter remotes send Page Down / Page Up.
    else if (projecting() && (e.key === 'PageDown' || e.key === 'PageUp')) { step(e.key === 'PageDown' ? 1 : -1); e.preventDefault(); }
  });
  const typing = el => !!(el && el.matches && el.matches('input, textarea, select, [contenteditable="true"]'));
  document.addEventListener('keydown', e => {
    if (editor.isOpen() || (onlineDlg && onlineDlg.isOpen())) return;
    if (stageOpen) { if (!quickOpen && !e.metaKey && !e.ctrlKey && !e.altKey && stageKey(e.key, e.shiftKey, false)) e.preventDefault(); return; }
    // Ctrl+1…4 (⌘1…4 on a Mac) switch tabs.
    if ((e.ctrlKey || e.metaKey) && !e.altKey && /^[1-4]$/.test(e.key)) { switchTab(TABS[+e.key - 1]); focusTab(); e.preventDefault(); return; }
    if (typing(document.activeElement) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (projecting() && (e.key === 'PageDown' || e.key === 'PageUp')) { step(e.key === 'PageDown' ? 1 : -1); e.preventDefault(); }
    else if ((e.key === 'q' || e.key === 'Q') && tab !== 'notes') { addToQueue(); e.preventDefault(); }
    else if (e.key.length === 1 && /[a-z0-9"]/i.test(e.key)) { focusTab(); }
    else if (e.key === 'Enter' && current() && tab !== 'notes') { show(); e.preventDefault(); }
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
  stage.addEventListener('click', e => { if (e.target.closest('.qbar, .stage-close')) return; step(1); });

  // ---------- Bible version picker ----------
  const vSel = $('version');
  function renderVersions() {
    const opt = v => `<option value="${esc(v.code)}"${v.code === versionCode ? ' selected' : ''}>${esc(v.name)} (${esc(v.short)})${v.online ? ' · online' : ''}</option>`;
    vSel.innerHTML = VERSIONS.filter(v => !v.online).map(opt).join('')
      + (VERSIONS.some(v => v.online) ? `<optgroup label="Online (needs internet)">${VERSIONS.filter(v => v.online).map(opt).join('')}</optgroup>` : '')
      + (api.online ? '<option value="__more">More versions (NKJV, NIV, AMP…)…</option>' : '');
  }
  renderVersions();
  const onlineDlg = api.online ? window.createOnlineDialog({
    api, toast,
    onChanged(list) {
      VERSIONS = OFFLINE.concat(list.map(onlineToVersion));
      for (const k of [...engines.keys()]) if (k.startsWith('api:') && !VERSIONS.some(v => v.code === k)) engines.delete(k);
      if (!VERSIONS.some(v => v.code === versionCode)) { versionCode = 'kjv'; save('vf-version', 'kjv'); useEngine(engines.get('kjv')); refresh(); paintLive(); }
      renderVersions();
    },
  }) : null;
  // An online chapter arrived (or failed): redraw whatever shows it.
  let keyWarned = false;
  function onChapterLoaded(code, b, c) {
    if (code !== versionCode) return;
    if (bible.status && bible.status(b, c) === 'key' && !keyWarned) { keyWarned = true; toast(`The ${bible.SHORT} did not load. Your API.Bible plan may not include it; choose another in More versions.`); }
    if (tab === 'bible' && mode === 'ref' && chapterRef && chapterRef.b === b && chapterRef.c === c) renderList();
    if (live && !isLib(live) && live.b === b && live.c === c) paintLive(); else paintPreview();
  }
  vSel.addEventListener('change', async () => {
    const code = vSel.value;
    if (code === '__more') { vSel.value = versionCode; onlineDlg.open(); return; }
    vSel.disabled = true;
    try {
      useEngine(await engineFor(code));
      versionCode = code; save('vf-version', code);
      refresh(); paintLive();            // the verse on screen switches to the new version straight away
      toast(`Now showing the ${VERSIONS.find(v => v.code === code).name}.`);
    } catch (e) {
      vSel.value = versionCode; toast('Could not load that version.');
    } finally { vSel.disabled = false; }
  });

  // ---------- panels ----------
  editor = window.createEditor(api);
  const host = {
    library, builtins, saveLibrary, notes: notesData, saveNotes, editor, toast, copyText,
    canSaveFile: !!api.canSaveFile,
    saveFile: (name, text) => api.saveFile(name, text),
    show: r => show(r),
    step,
    changed: () => paintPreview(),
    projecting,
    isLive: r => !!(live && isLib(live) && live.id === r.id),
    repaintLive: () => paintLive(),
    removed: id => { if (live && isLib(live) && live.id === id) { live = null; paintLive(); } },
    refreshAll: () => { songs.refresh(); slides.refresh(); paintPreview(); },
  };
  songs = window.createLibraryPanel({ kind: 'song', top: $('songsTop'), list: $('songsList'), host });
  slides = window.createLibraryPanel({ kind: 'slides', top: $('slidesTop'), list: $('slidesList'), host });
  notes = window.createNotesPanel({ top: $('notesTop'), list: $('notesList'), host });

  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(paintLive, 80); });
  if (document.fonts) document.fonts.ready.then(paintLive);

  // Exposed for automated smoke tests only.
  window.__vf = { state: () => ({ live: live && labelOf(live), sel: sel && label(sel), blank, stageOpen, screens, look, tab, queue: queue.map(x => queueLabel(x.ref)) }) };

  switchTab(load('vf-tab', 'bible'));
  updateScreens();
  refresh(); focusTab();
})().catch(err => {
  const list = document.getElementById('list');
  if (list) list.innerHTML = '<div class="empty"><b>Verse Finder could not start.</b> Please reinstall the app.</div>';
  console.error(err);
});
