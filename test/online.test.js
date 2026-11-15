// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createBible } = require('../src/shared/bible.js');
const { USFM, parseChapterText, createOnlineEngine } = require('../src/shared/online-bible.js');

const kjv = createBible(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'kjv.json'), 'utf8')));

test('book codes cover all 66 books in order', () => {
  assert.equal(USFM.length, 66);
  assert.equal(USFM[42], 'JHN');
  assert.equal(USFM[45], '1CO');
  assert.equal(new Set(USFM).size, 66);
});

test('API.Bible chapter text is split into verses', () => {
  const v = parseChapterText('     [1] In the beginning God created\n the heavens and the earth. [2] The earth was¶ without form; [3-4] Then God said… [5] ');
  assert.deepEqual(v, { 1: 'In the beginning God created the heavens and the earth.', 2: 'The earth was without form;', 3: 'Then God said…' });
  assert.deepEqual(parseChapterText(''), {});
});

test('online version loads a chapter once and shows it', async () => {
  const calls = [];
  let redraws = 0;
  const fetchChapter = async (id, ch) => { calls.push(ch); return { content: '[16] For God so loved the world (NKJV). [17] For God did not send His Son…', copyright: 'Scripture taken from the New King James Version®.' }; };
  const nkjv = createOnlineEngine(kjv, { id: 'abc123', short: 'NKJV', name: 'New King James Version' }, fetchChapter, () => redraws++);
  const r = nkjv.parseRef('jn 3 16');
  let d = nkjv.slideData(r);
  assert.equal(d.verses[0][1], 'Loading…');
  assert.equal(d.pending, true);
  await new Promise(res => setTimeout(res, 0));
  d = nkjv.slideData(r);
  assert.equal(d.verses[0][1], 'For God so loved the world (NKJV).');
  assert.equal(d.tr, 'NKJV');
  assert.equal(d.ref, 'John 3:16');
  assert.match(d.copy, /New King James/);
  assert.deepEqual(calls, ['JHN.3'], 'fetched once');
  assert.equal(redraws, 1);
  assert.equal(nkjv.verseText(42, 3, 1), 'This verse is not in the NKJV.');
  // References and navigation still work (they come from the KJV numbering).
  assert.equal(nkjv.label(nkjv.stepVerse(r, 1)), 'John 3:17');
});

test('a failed load says what to do and retries', async () => {
  let fail = true;
  const fetchChapter = async () => (fail ? { error: 'offline' } : { content: '[1] Text', copyright: '' });
  const e = createOnlineEngine(kjv, { id: 'x', short: 'NIV' }, fetchChapter, () => {});
  const r = e.parseRef('gen 1 1');
  e.slideData(r);
  await new Promise(res => setTimeout(res, 0));
  assert.match(e.slideData(r).verses[0][1], /Check the internet connection/);
  fail = false;
  await new Promise(res => setTimeout(res, 0));
  e.retry(r.b, r.c);           // picking it again retries
  await new Promise(res => setTimeout(res, 0));
  assert.equal(e.slideData(r).verses[0][1], 'Text');
});
