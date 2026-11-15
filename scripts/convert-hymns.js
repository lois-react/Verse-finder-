#!/usr/bin/env node
/*
 * Builds data/hymns.json from the Open Hymnal Project (public-domain hymns as ABC music files).
 *   git clone --depth 1 https://github.com/mzealey/openhymnal.git /some/dir
 *   node scripts/convert-hymns.js /some/dir/Complete data/hymns.json
 *
 * Words in ABC files sit under the notes as syllables ("A- maz- ing * grace!"), one w: line per
 * verse for each stretch of music. This joins the syllables back into words and breaks each
 * verse into lines using the hymn's metre (e.g. 8.6.8.6 = 8, 6, 8 and 6 syllables). Hymns whose
 * words cannot be rebuilt cleanly are left out rather than shown wrong.
 */
const fs = require('fs');
const path = require('path');

const [srcDir, out] = process.argv.slice(2);
if (!srcDir || !out) { console.error('usage: convert-hymns.js <openhymnal/Complete> <out.json>'); process.exit(1); }

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (e.name.endsWith('.abc')) files.push(p);
  }
})(srcDir);
files.sort();

const NAMED_METRES = { CM: [8, 6, 8, 6], LM: [8, 8, 8, 8], SM: [6, 6, 8, 6] };
function metreOf(raw) {
  if (!raw) return null;
  let s = raw.toUpperCase().replace(/WITH.*$/, '').replace(/REFRAIN|CHORUS/g, '').trim();
  let dbl = false;
  if (/\bD\b|DOUBLE/.test(s)) { dbl = true; s = s.replace(/\bD\b|DOUBLE/g, ''); }
  const named = s.replace(/[^A-Z]/g, '');
  let nums = NAMED_METRES[named] || (s.match(/\d+/g) || []).map(Number);
  if (!nums.length || nums.some(n => n < 3 || n > 14)) return null;
  return dbl ? nums.concat(nums) : nums;
}

function authorOf(text) {
  const m = text.match(/^%OHAUTHOR\s+(.+)$/m);
  if (!m || /none|unknown|traditional/i.test(m[1])) return '';
  return m[1].split(';').map(a => a.replace(/\(.*?\)/g, '').trim()).filter(Boolean)
    .map(a => { const [last, first] = a.split(',').map(x => x.trim()); return first ? `${first} ${last}` : last; }).join(', ');
}

// One w: line → syllables. Returns [{ text, joinNext }].
function syllables(line) {
  const out = [];
  const toks = line.replace(/\\-/g, '\u2010').replace(/\|/g, ' ').split(/\s+/).filter(Boolean);
  for (let t of toks) {
    if (t === '*' || t === '_' || t === '-') { if (t === '-' && out.length) out[out.length - 1].joinNext = true; continue; }
    // "maz-ing" inside one token is two syllables
    const parts = t.split(/-(?=.)/);
    parts.forEach((p, i) => {
      const join = i < parts.length - 1 || /-$/.test(p);
      const text = p.replace(/-$/, '').replace(/_/g, '').replace(/~/g, ' ').replace(/\u2010/g, '-');
      if (text) out.push({ text, joinNext: join });
    });
  }
  return out;
}

function joinSyllables(syls) {
  let s = '';
  syls.forEach((x, i) => { s += x.text + (x.joinNext || i === syls.length - 1 ? '' : ' '); });
  return s;
}

// Break a verse (array of syllables) into lines by metre; fall back to punctuation.
function toLines(syls, metre) {
  const n = syls.length;
  if (metre) {
    const sum = metre.reduce((a, b) => a + b, 0);
    if (n % sum === 0) {
      const lines = []; let i = 0;
      for (let rep = 0; rep < n / sum; rep++) for (const m of metre) { lines.push(joinSyllables(syls.slice(i, i + m))); i += m; }
      // A metre split should land on word ends.
      if (lines.every((l, k) => !syls[metre.slice(0, (k % metre.length) + 1).reduce((a, b) => a + b, 0) + Math.floor(k / metre.length) * sum - 1]?.joinNext)) { lines.metred = true; return lines; }
    }
  }
  // Fallback: new line after , ; : . ! ? once a line has a few words.
  const words = joinSyllables(syls).split(' ');
  const lines = []; let cur = [];
  for (const w of words) {
    cur.push(w);
    if (/[,;:.!?]["”’']?$/.test(w) && cur.length >= 4) { lines.push(cur.join(' ')); cur = []; }
  }
  if (cur.length) lines.push(cur.join(' '));
  return lines;
}

const tidy = l => l.replace(/\s+([,;:.!?])/g, '$1').replace(/\s+/g, ' ').replace(/^['"]\s+/, "'").trim()
  .replace(/^./, c => c.toUpperCase());
const BAD = /[|\\[\]{}^=<>%$]|\d/;

const hymns = [], skipped = [];
const seen = new Set();
for (const file of files) {
  const text = fs.readFileSync(file, 'latin1').replace(/\r\n?/g, '\n');
  const title = ((text.match(/^T:\s*(.+)$/m) || [])[1] || '').replace(/\s*\(.*\)\s*$/, '').trim();
  if (!title) { skipped.push([file, 'no title']); continue; }
  if (!/public domain/i.test(text)) { skipped.push([title, 'not marked public domain']); continue; }
  const key = title.toLowerCase().replace(/[^a-z]/g, '');
  if (seen.has(key)) continue;                      // same words set to another tune

  const lines = text.split('\n');
  // Group consecutive w: lines (one group per stretch of music).
  const groups = []; let cur = null;
  for (const l of lines) {
    if (/^w:/.test(l)) { if (!cur) { cur = []; groups.push(cur); } cur.push(l.slice(2).trim()); }
    else if (/^\[V:|^V:/.test(l) || /^[A-Ga-gz]/.test(l.trim())) cur = null;
    else if (/^%/.test(l) || !l.trim()) continue;
    else cur = null;
  }
  // Only the top voice's lyric groups: keep groups in order; most files put words only there.
  const nVerses = Math.max(0, ...groups.map(g => g.length));
  if (!nVerses) { skipped.push([title, 'no words']); continue; }
  const verses = Array.from({ length: nVerses }, () => []);
  let refrain = [], ok = true;
  for (const g of groups) {
    if (g.length === nVerses) g.forEach((l, i) => verses[i].push(...syllables(l)));
    else if (g.length === 1) refrain.push(...syllables(g[0]));
    else { ok = false; break; }
  }
  if (!ok) { skipped.push([title, 'verses do not line up']); continue; }

  const metre = metreOf((text.match(/^%OHMETRICAL\s+(.+)$/m) || [])[1]);
  const parts = verses.map(syls => {
    if (syls.length) syls[0] = { ...syls[0], text: syls[0].text.replace(/^\d+\.\s*/, '') };
    return toLines(syls.filter(x => x.text.trim()), metre).map(tidy).filter(Boolean);
  });
  // Extra verses written out as text (W: lines).
  let extra = null;
  for (const l of lines) {
    if (!/^W:/.test(l)) continue;
    const t = l.slice(2).trim();
    if (!t) { extra = null; continue; }
    if (/^\d+\./.test(t) || !extra) { extra = []; parts.push(extra); }
    extra.push(tidy(t.replace(/^\d+\.\s*/, '')));
  }
  const refrainLines = refrain.length ? toLines(refrain, null).map(tidy) : [];

  const all = parts.concat([refrainLines]).flat();
  // Signs that line breaks went wrong: a refrain that starts mid-sentence, a verse that ends
  // mid-sentence, or a new sentence starting partway through a line.
  const OKCAP = /^(God|Lord|Thee|Thou|Thy|Thine|His|He|Him|Jesus|Christ|I|O|Oh|Father|Spirit|Savior|Saviour|Son|King|Lamb|Holy|Zion|Israel|Heaven|Jehovah|Who|Whose|Whom|Amen|Alleluia|Hallelujah)\b/;
  const midBreak = l => (l.match(/[,;:] ([A-Z][a-z']*)/g) || []).some(m => !OKCAP.test(m.slice(2)));
  if (refrain.length && /^[a-z]/.test(refrain[0].text)) { skipped.push([title, 'chorus starts mid-sentence']); continue; }
  if (parts.some(p => /[A-Za-z]$/.test(p[p.length - 1]) && p.length > 1 && refrainLines.length)) { skipped.push([title, 'verse runs into chorus']); continue; }
  if (all.some(midBreak)) { skipped.push([title, 'line breaks unclear']); continue; }
  if (parts.some(p => !p.length) || all.some(l => BAD.test(l) || l.length > 70)) { skipped.push([title, 'words did not come out cleanly']); continue; }

  const sections = [];
  parts.forEach((p, i) => {
    sections.push(`Verse ${i + 1}\n${p.join('\n')}`);
    if (refrainLines.length) sections.push(`Chorus\n${refrainLines.join('\n')}`);
  });
  seen.add(key);
  hymns.push({ title, credit: authorOf(text), words: sections.join('\n\n') });
}

hymns.sort((a, b) => a.title.localeCompare(b.title));
fs.writeFileSync(out, JSON.stringify({ source: 'Open Hymnal Project (openhymnal.org), public domain', hymns }));
console.log(`${hymns.length} hymns written, ${skipped.length} skipped`);
const why = {}; skipped.forEach(([, r]) => { why[r] = (why[r] || 0) + 1; });
console.log(why);
