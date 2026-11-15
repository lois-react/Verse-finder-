/*
 * Verse Finder – songs, slides and service notes: pure helpers.
 * Loaded by the operator window (as window.VerseLibrary) and by the Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VerseLibrary = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A section that starts with a line like "Chorus", "[Verse 2]" or "Bridge:" gets that line
  // as its label. The label shows in the operator list but is not projected.
  const LABEL_RE = /^\s*\[?\s*((?:verse|v|chorus|refrain|pre-?chorus|bridge|tag|ending|intro|outro|coda|interlude|vamp|slide)\b[^\]\n]{0,20}?)\s*\]?\s*:?\s*$/i;

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // Words → slides. A blank line starts a new slide.
  function parseSections(words) {
    const blocks = String(words || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/);
    const out = [];
    for (const block of blocks) {
      const lines = block.split('\n').map(l => l.replace(/\s+$/, ''));
      while (lines.length && !lines[0].trim()) lines.shift();
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      if (!lines.length) continue;
      let label = '';
      if (lines.length > 1) {
        const m = lines[0].match(LABEL_RE);
        if (m) { label = m[1].replace(/\s+/g, ' ').trim(); lines.shift(); }
      }
      out.push({ label, text: lines.map(l => l.trim()).join('\n') });
    }
    return out;
  }

  function sectionLabel(sections, i) {
    const s = sections[i];
    if (!s) return '';
    if (s.label) return s.label.charAt(0).toUpperCase() + s.label.slice(1);
    return String(i + 1);
  }

  const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ');

  // Title matches first, then words matches. Every typed word must appear.
  function searchItems(items, q, kind) {
    const list = items.filter(it => !kind || it.kind === kind);
    const terms = fold(q).split(/\s+/).filter(Boolean);
    const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    if (!terms.length) return list.slice().sort(byTitle);
    const title = [], words = [];
    for (const it of list) {
      const t = fold(it.title + ' ' + (it.credit || ''));
      if (terms.every(w => t.includes(w))) title.push(it);
      else if (terms.every(w => (t + ' ' + fold(it.words)).includes(w))) words.push(it);
    }
    return title.sort(byTitle).concat(words.sort(byTitle));
  }

  function firstLine(it) {
    const s = parseSections(it.words)[0];
    return s ? s.text.split('\n')[0] : '';
  }

  // ---------- service notes ----------
  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeOf = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  function longDate(ts) {
    try { return new Date(ts).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return dayKey(new Date(ts)); }
  }

  // Plain-text summary to paste into WhatsApp or email.
  function summaryText(service) {
    const E = service.entries || [];
    const key = E.filter(e => e.key);
    const verses = E.filter(e => e.kind === 'verse');
    const songs = E.filter(e => e.kind === 'song');
    const notes = E.filter(e => e.kind === 'note');
    const out = [`Service notes – ${longDate(service.date)}`];
    if (service.title) out.push(service.title);
    if (key.length) { out.push('', 'KEY POINTS'); key.forEach(e => out.push(`★ ${e.text}`)); }
    if (verses.length) { out.push('', 'SCRIPTURES'); verses.forEach(e => out.push(e.detail ? `${e.text} – ${e.detail}` : e.text)); }
    if (songs.length) { out.push('', 'SONGS'); songs.forEach(e => out.push(e.text)); }
    if (notes.length) { out.push('', 'NOTES'); notes.forEach(e => out.push(`${timeOf(e.t)}  ${e.key ? '★ ' : ''}${e.text}`)); }
    if (!E.length) out.push('', 'No notes yet.');
    return out.join('\n');
  }

  // Validate an imported library file. Returns the items, or throws with a readable message.
  function importItems(json) {
    let data;
    try { data = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { throw new Error('That file is not a Verse Finder songs file.'); }
    const items = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : null;
    if (!items) throw new Error('That file is not a Verse Finder songs file.');
    return items
      .filter(it => it && typeof it.title === 'string' && typeof it.words === 'string')
      .map(it => ({
        id: typeof it.id === 'string' ? it.id : newId(),
        kind: it.kind === 'slides' ? 'slides' : 'song',
        title: it.title.slice(0, 200),
        credit: typeof it.credit === 'string' ? it.credit.slice(0, 200) : '',
        copyright: typeof it.copyright === 'string' ? it.copyright.slice(0, 300) : '',
        words: it.words.slice(0, 20000),
        showTitle: typeof it.showTitle === 'boolean' ? it.showTitle : it.kind !== 'slides',
        updated: typeof it.updated === 'number' ? it.updated : Date.now(),
      }));
  }

  // Tidy words copied from a lyrics web page: drop site clutter, keep one empty line between parts.
  const JUNK_RE = /^(\d+\s*)?embed$|^you might also like$|^\d+\s+contributors?|^see .* live$|^get tickets as low as|^translations?$|lyrics$/i;
  function cleanLyrics(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n').map(l => l.replace(/\s+/g, ' ').trim());
    const out = [];
    for (const l of lines) {
      if (JUNK_RE.test(l)) continue;
      const label = l.match(/^\[([^\]]{1,40})\]$/);           // "[Chorus]" → "Chorus" on its own line, starting a new part
      if (label) { if (out.length && out[out.length - 1] !== '') out.push(''); out.push(label[1].replace(/:.*$/, '').trim()); continue; }
      if (!l) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
      out.push(l);
    }
    while (out.length && out[out.length - 1] === '') out.pop();
    return out.join('\n');
  }

  // ---------- SongSelect (CCLI) files ----------
  // Churches with a CCLI licence download songs from SongSelect as .txt (lyrics) or .usr files.
  function songFromParts(title, words, authors, ccli, copyright) {
    const credit = [authors, ccli ? `CCLI Song # ${ccli}` : ''].filter(Boolean).join(' · ');
    return { id: newId(), kind: 'song', title: title.slice(0, 200), credit: credit.slice(0, 200), copyright: (copyright || '').slice(0, 300), words: words.slice(0, 20000), showTitle: true, updated: Date.now() };
  }

  // SongSelect "Lyrics" text download: title, blank line, labelled sections, then a footer that
  // starts with "CCLI Song #", followed by writers, copyright and terms.
  function parseSongSelectText(text) {
    const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    const title = (lines[i] || '').trim();
    if (!title) throw new Error('That file has no song title.');
    const foot = lines.findIndex((l, k) => k > i && /^\s*CCLI Song\s*#/i.test(l));
    const body = lines.slice(i + 1, foot < 0 ? lines.length : foot).join('\n').trim();
    if (!body) throw new Error(`No words found for ${title}.`);
    let ccli = '', authors = '', copyright = '';
    if (foot >= 0) {
      ccli = (lines[foot].match(/#\s*(\d+)/) || [])[1] || '';
      const rest = lines.slice(foot + 1).map(l => l.trim()).filter(Boolean);
      const c = rest.findIndex(l => /^(©|\(c\)|copyright)/i.test(l));
      authors = (c > 0 ? rest.slice(0, c) : rest.slice(0, 1)).join(' ').split('|').map(a => a.trim()).filter(Boolean).join(', ');
      if (/^(for use solely|ccli licen[cs]e)/i.test(authors)) authors = '';
      copyright = c >= 0 ? rest[c] : '';
    }
    return songFromParts(title, body, authors, ccli, copyright);
  }

  // SongSelect .usr file: INI style. Fields= names the parts, Words= holds them;
  // "/t" separates parts and "/n" separates lines.
  function parseUsr(text) {
    const get = key => { const m = String(text).match(new RegExp('^' + key + '=(.*)$', 'mi')); return m ? m[1].trim() : ''; };
    const title = get('Title');
    const wordsRaw = get('Words');
    if (!title || !wordsRaw) throw new Error('That is not a SongSelect song file.');
    const fields = get('Fields').split('/t');
    const parts = wordsRaw.split('/t').map(p => p.split('/n').map(l => l.trim()).join('\n').trim());
    const words = parts.map((p, k) => (fields[k] ? `${fields[k].trim()}\n${p}` : p)).filter(p => p.trim()).join('\n\n');
    const ccli = (String(text).match(/^\[S A?(\d+)\]/mi) || [])[1] || '';
    const authors = get('Author').split('|').map(a => a.trim()).filter(Boolean).join(', ');
    return songFromParts(title, words, authors, ccli, get('Copyright').replace(/\|/g, ', '));
  }

  // Any file the Import button accepts: Verse Finder export (.json), SongSelect .usr or .txt.
  function importFile(name, text) {
    const n = String(name).toLowerCase();
    if (n.endsWith('.json')) return importItems(text);
    if (n.endsWith('.usr')) return [parseUsr(text)];
    if (n.endsWith('.txt')) return [parseSongSelectText(text)];
    throw new Error(`${name}: use a Verse Finder .json file or a SongSelect .txt or .usr file.`);
  }

  // Merge imported items: same id or same title+kind replaces, everything else is added.
  function mergeItems(existing, incoming) {
    const out = existing.slice();
    let added = 0, replaced = 0;
    for (const it of incoming) {
      const i = out.findIndex(x => x.id === it.id || (x.kind === it.kind && x.title.toLowerCase() === it.title.toLowerCase()));
      if (i >= 0) { out[i] = { ...it, id: out[i].id }; replaced++; } else { out.push(it); added++; }
    }
    return { items: out, added, replaced };
  }

  // Examples added on first run so the Songs and Slides tabs show how they work.
  // Both hymns are in the public domain.
  function sampleItems() {
    const now = Date.now();
    return [
      { id: 'sample-amazing-grace', kind: 'song', title: 'Amazing Grace', credit: 'John Newton', showTitle: true, updated: now, words:
`Amazing grace! how sweet the sound
That saved a wretch like me!
I once was lost, but now am found,
Was blind, but now I see.

'Twas grace that taught my heart to fear,
And grace my fears relieved;
How precious did that grace appear
The hour I first believed!

Through many dangers, toils and snares,
I have already come;
'Tis grace hath brought me safe thus far,
And grace will lead me home.

The Lord has promised good to me,
His word my hope secures;
He will my shield and portion be
As long as life endures.

When we've been there ten thousand years,
Bright shining as the sun,
We've no less days to sing God's praise
Than when we'd first begun.` },
      { id: 'sample-blessed-assurance', kind: 'song', title: 'Blessed Assurance', credit: 'Fanny Crosby', showTitle: true, updated: now, words:
`Verse 1
Blessed assurance, Jesus is mine!
O what a foretaste of glory divine!
Heir of salvation, purchase of God,
Born of His Spirit, washed in His blood.

Chorus
This is my story, this is my song,
Praising my Saviour all the day long;
This is my story, this is my song,
Praising my Saviour all the day long.

Verse 2
Perfect submission, perfect delight,
Visions of rapture now burst on my sight;
Angels descending bring from above
Echoes of mercy, whispers of love.

Chorus
This is my story, this is my song,
Praising my Saviour all the day long;
This is my story, this is my song,
Praising my Saviour all the day long.

Verse 3
Perfect submission, all is at rest,
I in my Saviour am happy and blest,
Watching and waiting, looking above,
Filled with His goodness, lost in His love.

Chorus
This is my story, this is my song,
Praising my Saviour all the day long;
This is my story, this is my song,
Praising my Saviour all the day long.` },
      { id: 'sample-welcome', kind: 'slides', title: 'Welcome (example)', credit: '', showTitle: false, updated: now, words:
`Welcome to church
We are glad you are here

Please switch your phone to silent

Testimonies
(Edit this slide and type the names, one per line)` },
    ];
  }

  return { newId, cleanLyrics, parseSongSelectText, parseUsr, importFile, parseSections, sectionLabel, searchItems, firstLine, dayKey, timeOf, longDate, summaryText, importItems, mergeItems, sampleItems };
});
