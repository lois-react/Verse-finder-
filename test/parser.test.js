// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createBible, same } = require('../src/shared/bible.js');

const BIBLE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'kjv.json'), 'utf8'));
const bible = createBible(BIBLE);
const { parseRef, label, searchWords, stepVerse, stepChapter, slideData, NAMES } = bible;

const ref = (s, ctx) => {
  const r = parseRef(s, ctx);
  assert.ok(r, `"${s}" should parse`);
  assert.ok(!r.err, `"${s}" gave error: ${r && r.err}`);
  return r;
};
const lab = (s, ctx) => label(ref(s, ctx));

test('Bible data is the complete KJV', () => {
  assert.equal(BIBLE.length, 66);
  let verses = 0;
  BIBLE.forEach(b => b[1].forEach(c => { verses += c.length; }));
  assert.equal(verses, 31102);
  assert.equal(NAMES[0], 'Genesis');
  assert.equal(NAMES[65], 'Revelation');
});

test('short references', () => {
  assert.equal(lab('jn 3 16'), 'John 3:16');
  assert.equal(lab('John 3:16'), 'John 3:16');
  assert.equal(lab('rev 21:4'), 'Revelation 21:4');
  assert.equal(lab('rom 8 28'), 'Romans 8:28');
  assert.equal(lab('isa 40 31'), 'Isaiah 40:31');
  assert.equal(lab('gen 1.1'), 'Genesis 1:1');
  assert.equal(lab('Matt. 5:3'), 'Matthew 5:3');
  assert.match(bible.verseText(42, 3, 16), /^For God so loved the world/);
});

test('ranges', () => {
  const r = ref('1 cor 13 4-7');
  assert.equal(label(r), '1 Corinthians 13:4–7');
  assert.deepEqual([r.b, r.c, r.v1, r.v2], [45, 13, 4, 7]);
  assert.equal(lab('1cor 13:4–7'), '1 Corinthians 13:4–7');
  assert.equal(lab('ps 23 1-200'), 'Psalms 23:1–6', 'range end clamps to the chapter');
});

test('chapter only', () => {
  const r = ref('ps 23');
  assert.equal(r.chapterOnly, true);
  assert.deepEqual([NAMES[r.b], r.c, r.v1], ['Psalms', 23, 1]);
  assert.equal(ref('psalm 23').c, 23);
});

test('numbered books and spelled-out ordinals', () => {
  assert.equal(lab('1 jn 1 9'), '1 John 1:9');
  assert.equal(lab('first john 4 8'), '1 John 4:8');
  assert.equal(lab('2nd tim 3 16'), '2 Timothy 3:16');
  assert.equal(lab('3 john 2'), '3 John 1:2', 'single-chapter book: number is the verse');
  assert.equal(lab('jude 3'), 'Jude 1:3');
  assert.equal(lab('song 2 4'), 'Song of Solomon 2:4');
  assert.equal(lab('phil 4 13'), 'Philippians 4:13');
  assert.equal(lab('philem 6'), 'Philemon 1:6');
});

test('verse number alone jumps within the current chapter', () => {
  const ctx = { b: 42, c: 3 }; // John 3
  assert.equal(lab('17', ctx), 'John 3:17');
  assert.equal(lab('16-18', ctx), 'John 3:16–18');
  assert.equal(parseRef('17', null), null, 'needs a current chapter');
});

test('chapter:verse alone jumps within the current book', () => {
  const ctx = { b: 39, c: 1 }; // Matthew 1
  assert.equal(lab('5:3', ctx), 'Matthew 5:3');
  assert.equal(lab('5 3', ctx), 'Matthew 5:3');
});

test('helpful errors', () => {
  assert.equal(parseRef('jn 3 99').err, 'John 3 has 36 verses.');
  assert.equal(parseRef('jn 30').err, 'John has 21 chapters.');
  assert.equal(parseRef('99', { b: 42, c: 3 }).err, 'John 3 has 36 verses.');
  assert.equal(parseRef('obad 2 1').err, 'Obadiah has 1 chapter.');
});

test('words are not mistaken for references', () => {
  assert.equal(parseRef('living water'), null);
  assert.equal(parseRef('love'), null);
});

test('word search', () => {
  const hits = searchWords('living water');
  assert.ok(hits.length > 0);
  assert.ok(hits.some(h => label(h) === 'John 4:10'));
  for (const h of hits) assert.match(bible.verseText(h.b, h.c, h.v1).toLowerCase(), /living.*water|water.*living/);
  assert.equal(searchWords('the').length, bible.MAX_RESULTS, 'results are capped');
  assert.deepEqual(searchWords('xyzzyq'), []);
});

test('verse and chapter stepping', () => {
  const j316 = ref('jn 3 16');
  assert.equal(label(stepVerse(j316, 1)), 'John 3:17');
  assert.equal(label(stepVerse(j316, -1)), 'John 3:15');
  assert.equal(label(stepVerse(ref('jn 3 36'), 1)), 'John 4:1');
  assert.equal(label(stepVerse(ref('mal 4 6'), 1)), 'Matthew 1:1');
  assert.equal(label(stepVerse(ref('matt 1 1'), -1)), 'Malachi 4:6');
  assert.equal(stepVerse(ref('rev 22 21'), 1), null);
  assert.equal(stepVerse(ref('gen 1 1'), -1), null);
  assert.equal(label(stepVerse(ref('1 cor 13 4-7'), 1)), '1 Corinthians 13:8', 'steps past the end of a range');
  assert.equal(label(stepChapter(j316, 1)), 'John 4:1');
  assert.equal(label(stepChapter(ref('jn 1 5'), -1)), 'Luke 24:1');
  assert.equal(stepChapter(ref('rev 22 1'), 1), null);
});

test('slide payload carries plain verse text', () => {
  const d = slideData(ref('1 cor 13 4-5'));
  assert.equal(d.ref, '1 Corinthians 13:4–5');
  assert.equal(d.verses.length, 2);
  assert.equal(d.verses[0][0], 4);
  assert.match(d.verses[0][1], /^Charity suffereth long/);
  assert.equal(slideData(null), null);
  assert.ok(same(ref('jn 3 16'), ref('John 3:16')));
});
