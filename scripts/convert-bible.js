#!/usr/bin/env node
/*
 * Converts a Bible from the scrollmapper/bible_databases JSON format
 * (https://github.com/scrollmapper/bible_databases, formats/json/<CODE>.json)
 * into Verse Finder's format, lined up verse-for-verse with data/kjv.json.
 *
 *   node scripts/convert-bible.js <downloaded.json> <out.json>
 *
 * A verse the translation does not have becomes "" (Verse Finder shows a note there).
 */
const fs = require('fs');
const path = require('path');
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: convert-bible.js <downloaded.json> <out.json>'); process.exit(1); }

const KJV = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'kjv.json'), 'utf8'));
const data = JSON.parse(fs.readFileSync(src, 'utf8'));
if (!data || !Array.isArray(data.books)) throw new Error('not a scrollmapper JSON Bible');
const books = data.books.slice(0, 66);
if (books.length !== 66) throw new Error(`expected 66 books, found ${data.books.length}`);

const clean = t => String(t == null ? '' : t)
  .replace(/<[^>]*>/g, '')          // stray markup
  .replace(/\{[^}]*\}/g, '')        // {editorial notes}
  .replace(/¶\s*/g, '')
  .replace(/([a-z])([A-Z])/g, '$1 $2') // words glued together in some sources (Darby: "ofGod")
  .replace(/\s+/g, ' ')
  .trim();

let missing = 0, extra = 0, total = 0;
const result = KJV.map(([name, chapters], bi) => {
  const bk = books[bi];
  const byCh = new Map((bk.chapters || []).map(c => [+c.chapter, new Map((c.verses || []).map(v => [+v.verse, clean(v.text)]))]));
  return [name, chapters.map((verses, ci) => {
    const vmap = byCh.get(ci + 1) || new Map();
    for (const k of vmap.keys()) if (k > verses.length) extra++;
    return verses.map((_, vi) => { total++; const t = vmap.get(vi + 1) || ''; if (!t) missing++; return t; });
  })];
});
fs.writeFileSync(out, JSON.stringify(result));
console.log(`${path.basename(out)}: ${data.translation} | ${total} verses, ${missing} missing, ${extra} extra (dropped) | ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
