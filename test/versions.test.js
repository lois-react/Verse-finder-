// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createBible } = require('../src/shared/bible.js');

const DATA = path.join(__dirname, '..', 'data');
const read = code => JSON.parse(fs.readFileSync(path.join(DATA, `${code}.json`), 'utf8'));
const KJV = read('kjv');
const CODES = ['bsb', 'nheb', 'asv', 'bbe', 'ylt', 'darby'];

for (const code of CODES) {
  test(`${code.toUpperCase()} lines up verse-for-verse with the KJV`, () => {
    const B = read(code);
    assert.equal(B.length, 66);
    let missing = 0;
    B.forEach(([name, chapters], b) => {
      assert.equal(name, KJV[b][0]);
      assert.equal(chapters.length, KJV[b][1].length, `${name} chapters`);
      chapters.forEach((vs, c) => {
        assert.equal(vs.length, KJV[b][1][c].length, `${name} ${c + 1} verses`);
        vs.forEach(t => { if (!t) missing++; else assert.doesNotMatch(t, /[<>{}]|\b[a-z]+[A-Z]/, 'clean text'); });
      });
    });
    assert.ok(missing < 25, `${missing} missing verses`);
  });
}

test('references and search work in another version', () => {
  const bsb = createBible(read('bsb'), { short: 'BSB' });
  const r = bsb.parseRef('jn 3 16');
  assert.match(bsb.verseText(r.b, r.c, r.v1), /^For God so loved the world that He gave His one and only Son/);
  const d = bsb.slideData(r);
  assert.equal(d.tr, 'BSB');
  assert.equal(d.ref, 'John 3:16');
  // A verse the BSB leaves out shows a note instead of a blank slide.
  const gone = bsb.parseRef('acts 8 37');
  assert.equal(bsb.slideData(gone).verses[0][1], 'This verse is not in the BSB.');
  // …and is skipped inside a range.
  assert.deepEqual(bsb.slideData(bsb.parseRef('acts 8 36-38')).verses.map(v => v[0]), [36, 38]);
  assert.ok(bsb.searchWords('one and only son').some(h => bsb.label(h) === 'John 3:16'));
});
