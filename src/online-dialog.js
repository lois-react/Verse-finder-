'use strict';
/*
 * "More versions" window: paste an API.Bible key, then tick the versions to add (NKJV, NIV, AMP…).
 * opts: { api, toast, onChanged(versions) }
 */
window.createOnlineDialog = function createOnlineDialog(opts) {
  const { api, toast, onChanged } = opts;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const root = $('onlineDlg'), keyIn = $('olKey'), err = $('olErr'), listEl = $('olList'), filter = $('olFilter');
  const POPULAR = /\b(NKJV|NIV|AMP|AMPC|NLT|ESV|NASB|NASB1995|CSB|MSG|GNT|GNB|NIrV|CEV|NET|WEB|TPT)\b/i;
  let bibles = [], chosen = new Map(), lastFocus = null;

  function step(n) {
    $('olStep1').hidden = n !== 1;
    $('olStep2').hidden = n !== 2;
    err.textContent = '';
  }
  function message(code) {
    return code === 'format' ? 'That does not look like an API.Bible key. Copy the whole key and paste it again.'
      : code === 'key' ? 'API.Bible did not accept that key. Check you copied the whole key.'
      : code === 'nokey' ? 'Paste your API.Bible key first.'
      : 'Could not reach API.Bible. Check the internet connection and try again.';
  }

  function renderList() {
    const q = filter.value.trim().toLowerCase();
    const shown = bibles.filter(b => !q || (b.name + ' ' + b.short).toLowerCase().includes(q));
    // Popular versions first.
    shown.sort((a, b) => (POPULAR.test(b.short) - POPULAR.test(a.short)) || a.name.localeCompare(b.name));
    listEl.innerHTML = shown.length ? shown.map(b => `
      <label class="olrow"><input type="checkbox" data-id="${esc(b.id)}"${chosen.has(b.id) ? ' checked' : ''}>
        <span><b>${esc(b.short || b.name)}</b> ${esc(b.name)}</span></label>`).join('')
      : '<div class="empty">No version matches.</div>';
    $('olCount').textContent = chosen.size ? `${chosen.size} chosen` : 'None chosen';
  }
  listEl.addEventListener('change', e => {
    const id = e.target.dataset.id; if (!id) return;
    const b = bibles.find(x => x.id === id);
    if (e.target.checked) chosen.set(id, b); else chosen.delete(id);
    renderList();
  });
  filter.addEventListener('input', renderList);

  async function showBibles(list) {
    bibles = list || [];
    step(2);
    filter.value = '';
    renderList();
    filter.focus();
  }

  async function open() {
    lastFocus = document.activeElement;
    root.hidden = false;
    const st = await api.online.status();
    chosen = new Map((st.versions || []).map(v => [v.id, v]));
    keyIn.value = '';
    if (!st.hasKey) { step(1); keyIn.focus(); return; }
    step(2);
    listEl.innerHTML = '<div class="empty">Loading the list of versions…</div>';
    const r = await api.online.bibles();
    if (r.error) { step(1); err.textContent = message(r.error); keyIn.focus(); return; }
    showBibles(r.bibles);
  }
  function close() { root.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }

  $('olCheck').addEventListener('click', async () => {
    const key = keyIn.value.trim();
    if (!key) { err.textContent = message('nokey'); keyIn.focus(); return; }
    $('olCheck').disabled = true; err.textContent = 'Checking the key…';
    const r = await api.online.setKey(key);
    $('olCheck').disabled = false;
    if (r.error) { err.textContent = message(r.error); return; }
    showBibles(r.bibles);
  });
  $('olSave').addEventListener('click', async () => {
    const list = await api.online.setVersions([...chosen.values()]);
    close();
    onChanged(list);
    toast(list.length ? `Added ${list.map(v => v.short || v.name).join(', ')}. Pick it from the version list.` : 'No online versions chosen.');
  });
  $('olChangeKey').addEventListener('click', () => { step(1); keyIn.focus(); });
  $('olRemove').addEventListener('click', async () => {
    await api.online.removeKey();
    chosen.clear(); close(); onChanged([]);
    toast('Removed the API.Bible key and its versions.');
  });
  root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  root.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && e.target === keyIn) { e.preventDefault(); $('olCheck').click(); }
  });
  root.addEventListener('mousedown', e => { if (e.target === root) close(); });

  return { open, isOpen: () => !root.hidden };
};
