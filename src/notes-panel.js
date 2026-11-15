'use strict';
/*
 * Notes tab: notes for each service, with key points highlighted. Verses and songs put on
 * screen are added automatically, so the notes also list every scripture and song used.
 *
 * host: { notes, saveNotes(), toast(msg), canSaveFile, saveFile(name, text), copyText(text) }
 * notes = { services: [{ id, date, title, entries: [{ id, t, kind, text, detail?, key?, ref? }] }], autolog }
 */
window.createNotesPanel = function createNotesPanel(opts) {
  const { top, list, host } = opts;
  const L = window.VerseLibrary;
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const data = host.notes;
  if (!Array.isArray(data.services)) data.services = [];
  if (typeof data.autolog !== 'boolean') data.autolog = true;

  top.innerHTML = `
    <div class="notesbar">
      <select id="svcPick" aria-label="Which service"></select>
      <input id="svcTitle" type="text" maxlength="200" placeholder="Sermon title or preacher (optional)" aria-label="Sermon title or preacher">
    </div>
    <input class="bigq" id="noteIn" autocomplete="off" spellcheck="true" placeholder="Type a note and press Enter" aria-label="New note">
    <div class="status" id="notesStatus">Enter adds a note. Ctrl+Enter adds it as a key point. Click ☆ on any line to highlight it.</div>
    <div class="libbar">
      <button class="btn" type="button" data-act="copy" title="Copy a summary to paste into WhatsApp or email">Copy notes</button>
      ${host.canSaveFile ? '<button class="btn" type="button" data-act="save">Save as file</button>' : ''}
      <button class="btn" type="button" data-act="new" title="Start notes for a new service">New service</button>
      <label class="check"><input type="checkbox" id="autolog"> Add the verses and songs I show</label>
    </div>`;
  const pick = top.querySelector('#svcPick'), titleIn = top.querySelector('#svcTitle');
  const noteIn = top.querySelector('#noteIn'), autolog = top.querySelector('#autolog');
  autolog.checked = data.autolog;

  let viewId = data.services.length ? data.services[data.services.length - 1].id : null;
  const today = () => L.dayKey(new Date());
  const svc = id => data.services.find(s => s.id === id) || null;
  const viewing = () => svc(viewId);

  function newService() {
    const s = { id: L.newId(), date: Date.now(), title: '', entries: [] };
    data.services.push(s);
    viewId = s.id;
    return s;
  }
  // Today's service, created on first use.
  function todays() {
    const last = data.services[data.services.length - 1];
    if (last && L.dayKey(new Date(last.date)) === today()) return last;
    return newService();
  }
  // Notes go to the service on screen; with nothing chosen, to today's.
  function target() { return viewing() || todays(); }

  function save() { host.saveNotes(); }

  function renderPicker() {
    const opts = data.services.slice().reverse().map(s => {
      const isToday = L.dayKey(new Date(s.date)) === today();
      const name = (isToday ? 'Today' : L.longDate(s.date)) + (s.title ? ` · ${s.title}` : '');
      return `<option value="${s.id}"${s.id === viewId ? ' selected' : ''}>${esc(name)}</option>`;
    });
    pick.innerHTML = opts.length ? opts.join('') : '<option value="">Today</option>';
    const v = viewing();
    titleIn.value = v ? v.title || '' : '';
  }

  function render(scrollEnd) {
    renderPicker();
    const v = viewing();
    const E = v ? v.entries : [];
    if (!E.length) {
      list.innerHTML = `<div class="empty"><b>Notes for this service.</b> Type a note above and press Enter. Verses and songs you put on screen are added here automatically, so you end up with a list of everything used. Click ☆ to mark the preacher's key points, then Copy notes to paste them into WhatsApp or an email.</div>`;
      return;
    }
    list.innerHTML = E.map(e => {
      const auto = e.kind !== 'note';
      const body = auto
        ? `<b>${esc(e.text)}</b>${e.detail ? ` – ${esc(e.detail)}` : ''}`
        : esc(e.text);
      return `<div class="note-row${e.key ? ' key' : ''}${auto ? ' auto' : ''}" data-id="${e.id}">
        <span class="time">${L.timeOf(e.t)}</span>
        <div class="ntext"${auto ? '' : ' contenteditable="true" spellcheck="true"'}>${body}</div>
        <button class="icon star" type="button" aria-pressed="${!!e.key}" title="${e.key ? 'Remove highlight' : 'Mark as a key point'}">${e.key ? '★' : '☆'}</button>
        <button class="icon del" type="button" title="Delete this line" aria-label="Delete this line">×</button>
      </div>`;
    }).join('');
    if (scrollEnd) list.scrollTop = list.scrollHeight;
  }

  function add(text, key) {
    text = text.trim(); if (!text) return;
    const s = target();
    s.entries.push({ id: L.newId(), t: Date.now(), kind: 'note', text, key: !!key });
    viewId = s.id;
    save(); render(true);
  }

  // Called by the app whenever something goes on screen.
  // info: { kind: 'verse', b, c, v1, v2, text, detail } | { kind: 'song', id, text }
  function logShown(info) {
    if (!data.autolog || !info) return;
    const s = todays();
    const E = s.entries;
    if (info.kind === 'song') {
      if (E.some(e => e.kind === 'song' && e.ref === info.id)) return;   // each song once per service
      E.push({ id: L.newId(), t: Date.now(), kind: 'song', text: info.text, ref: info.id });
    } else if (info.kind === 'verse') {
      const last = E[E.length - 1];
      if (last && last.kind === 'verse' && last.ref) {
        const r = last.ref;
        if (r.b === info.b && r.c === info.c && info.v1 >= r.v1 && info.v2 <= r.v2) return;   // already listed
        // Reading on verse by verse: grow the last entry into a range.
        if (r.b === info.b && r.c === info.c && info.v1 === r.v2 + 1) {
          last.ref = { b: r.b, c: r.c, v1: r.v1, v2: info.v2 };
          last.text = info.rangeLabel(last.ref);
          last.detail = info.rangeText(last.ref);
          save(); if (viewId === s.id) render(true);
          return;
        }
      }
      E.push({ id: L.newId(), t: Date.now(), kind: 'verse', text: info.text, detail: info.detail, ref: { b: info.b, c: info.c, v1: info.v1, v2: info.v2 } });
    } else return;
    if (!viewId) viewId = s.id;
    save();
    if (viewId === s.id) render(true);
  }

  noteIn.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); add(noteIn.value, e.ctrlKey || e.metaKey); noteIn.value = ''; }
    else if (e.key === 'Escape') { noteIn.value = ''; }
  });
  titleIn.addEventListener('input', () => { const s = target(); s.title = titleIn.value; save(); });
  titleIn.addEventListener('change', renderPicker);
  pick.addEventListener('change', () => { viewId = pick.value || null; render(true); });
  autolog.addEventListener('change', () => { data.autolog = autolog.checked; save(); });

  top.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]'); if (!act) return;
    const s = target();
    if (act.dataset.act === 'copy') {
      const ok = await host.copyText(L.summaryText(s));
      host.toast(ok ? 'Notes copied. Paste them into WhatsApp, an email or a document.' : 'Could not copy. Select the notes and copy them by hand.');
    } else if (act.dataset.act === 'save') {
      try {
        const name = `Service notes ${L.dayKey(new Date(s.date))}.txt`;
        const saved = await host.saveFile(name, L.summaryText(s));
        if (saved) host.toast(`Saved ${saved}.`);
      } catch (err) { host.toast('Could not save the file.'); }
    } else if (act.dataset.act === 'new') {
      newService(); save(); render(); noteIn.focus();
      host.toast('Started notes for a new service.');
    }
  });

  list.addEventListener('click', e => {
    const row = e.target.closest('.note-row'); if (!row) return;
    const s = viewing(); if (!s) return;
    const i = s.entries.findIndex(x => x.id === row.dataset.id); if (i < 0) return;
    if (e.target.closest('.star')) { s.entries[i].key = !s.entries[i].key; save(); render(); }
    else if (e.target.closest('.del')) { s.entries.splice(i, 1); save(); render(); }
  });
  // Edit a note in place: click it, type, then Enter or click away.
  list.addEventListener('keydown', e => {
    if (e.target.matches('.ntext[contenteditable]') && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.target.blur(); }
  });
  list.addEventListener('focusout', e => {
    if (!e.target.matches('.ntext[contenteditable]')) return;
    const row = e.target.closest('.note-row'), s = viewing(); if (!s) return;
    const entry = s.entries.find(x => x.id === row.dataset.id); if (!entry) return;
    const text = e.target.textContent.trim();
    if (!text) s.entries.splice(s.entries.indexOf(entry), 1); else entry.text = text;
    save(); render();
  });

  render(true);
  return { input: noteIn, logShown, render };
};
