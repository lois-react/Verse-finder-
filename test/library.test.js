// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../src/shared/library.js');

test('a blank line starts a new slide', () => {
  const s = L.parseSections('Line one\nLine two\n\nLine three\n\n\n\nLine four  \n');
  assert.deepEqual(s.map(x => x.text), ['Line one\nLine two', 'Line three', 'Line four']);
  assert.deepEqual(L.parseSections(''), []);
  assert.deepEqual(L.parseSections('\n\n  \n'), []);
  assert.equal(L.parseSections('a\r\n\r\nb').length, 2, 'Windows line endings');
});

test('section labels are kept off the screen', () => {
  const s = L.parseSections('Verse 1\nBlessed assurance\n\n[Chorus]\nThis is my story\n\nBridge:\nHoly\n\nJust words');
  assert.deepEqual(s.map(x => x.label), ['Verse 1', 'Chorus', 'Bridge', '']);
  assert.deepEqual(s.map(x => x.text), ['Blessed assurance', 'This is my story', 'Holy', 'Just words']);
  assert.equal(L.sectionLabel(s, 1), 'Chorus');
  assert.equal(L.sectionLabel(s, 3), '4', 'unlabelled sections are numbered');
  // A one-line slide that happens to say "Chorus" is still shown.
  assert.deepEqual(L.parseSections('Chorus').map(x => x.text), ['Chorus']);
  // Ordinary lyric lines are not mistaken for labels.
  assert.equal(L.parseSections('Verily I say\nunto you')[0].label, '');
});

test('song search: title first, then words', () => {
  const items = L.sampleItems();
  assert.deepEqual(L.searchItems(items, 'grace', 'song').map(i => i.title), ['Amazing Grace']);
  assert.deepEqual(L.searchItems(items, 'my story', 'song').map(i => i.title), ['Blessed Assurance']);
  assert.deepEqual(L.searchItems(items, 'crosby').map(i => i.title), ['Blessed Assurance']);
  assert.deepEqual(L.searchItems(items, '', 'song').map(i => i.title), ['Amazing Grace', 'Blessed Assurance']);
  assert.deepEqual(L.searchItems(items, '', 'slides').map(i => i.title), ['Welcome (example)']);
  assert.deepEqual(L.searchItems(items, 'zzzz'), []);
});

test('sample hymns split into the expected slides', () => {
  const [ag, ba] = L.sampleItems();
  assert.equal(L.parseSections(ag.words).length, 5);
  const b = L.parseSections(ba.words);
  assert.equal(b.length, 6);
  assert.deepEqual(b.map(x => x.label), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus', 'Verse 3', 'Chorus']);
});

test('import checks the file and merges by title', () => {
  assert.throws(() => L.importItems('not json'), /not a Verse Finder songs file/);
  assert.throws(() => L.importItems('{"x":1}'), /not a Verse Finder songs file/);
  const incoming = L.importItems(JSON.stringify({ items: [{ title: 'amazing grace', words: 'new words' }, { title: 'New Song', words: 'x' }, { nope: 1 }] }));
  assert.equal(incoming.length, 2);
  const { items, added, replaced } = L.mergeItems(L.sampleItems(), incoming);
  assert.equal(added, 1); assert.equal(replaced, 1);
  assert.equal(items.find(i => i.id === 'sample-amazing-grace').words, 'new words');
});

test('notes summary lists key points, scriptures and songs', () => {
  const t = new Date(2026, 10, 15, 10, 5).getTime();
  const text = L.summaryText({ date: t, entries: [
    { kind: 'song', text: 'Amazing Grace', t },
    { kind: 'verse', text: 'John 3:16', detail: 'For God so loved the world…', t },
    { kind: 'note', text: 'God loves everyone', key: true, t },
    { kind: 'note', text: 'Read John 3 this week', t },
  ] });
  assert.match(text, /^Service notes – /);
  assert.match(text, /KEY POINTS\n★ God loves everyone/);
  assert.match(text, /SCRIPTURES\nJohn 3:16 – For God so loved the world…/);
  assert.match(text, /SONGS\nAmazing Grace/);
  assert.match(text, /NOTES\n10:05  ★ God loves everyone\n10:05  Read John 3 this week/);
  assert.match(L.summaryText({ date: t, entries: [] }), /No notes yet/);
});

test('SongSelect lyrics text file', () => {
  const txt = `﻿Amazing Grace

Verse 1
Amazing grace how sweet the sound
That saved a wretch like me

Chorus
Praise the Lord

CCLI Song # 22025
John Newton | John P. Rees
Public Domain
For use solely with the SongSelect® Terms of Use. All rights reserved. www.ccli.com
CCLI License # 123456\r\n`;
  const s = L.parseSongSelectText(txt);
  assert.equal(s.title, 'Amazing Grace');
  assert.equal(s.credit, 'John Newton, John P. Rees · CCLI Song # 22025');
  const secs = L.parseSections(s.words);
  assert.deepEqual(secs.map(x => x.label), ['Verse 1', 'Chorus']);
  assert.equal(secs[1].text, 'Praise the Lord');
  assert.ok(!/CCLI|License/.test(s.words), 'footer is not projected');
  assert.throws(() => L.parseSongSelectText('Title only\n'), /No words/);
});

test('SongSelect .usr file', () => {
  const usr = `[File]
Type=SongSelect Import File
Version=3.0
[S A22025]
Title=Amazing Grace
Author=John Newton | John P. Rees
Copyright=Public Domain
Admin=
Keys=G
Fields=Verse 1/tChorus
Words=Amazing grace how sweet the sound/nThat saved a wretch like me/tPraise the Lord/nPraise Him
`;
  const s = L.parseUsr(usr);
  assert.equal(s.title, 'Amazing Grace');
  assert.equal(s.credit, 'John Newton, John P. Rees · CCLI Song # 22025');
  const secs = L.parseSections(s.words);
  assert.deepEqual(secs.map(x => x.label), ['Verse 1', 'Chorus']);
  assert.equal(secs[1].text, 'Praise the Lord\nPraise Him');
  assert.equal(L.importFile('song.USR', usr)[0].title, 'Amazing Grace');
  assert.throws(() => L.importFile('song.doc', 'x'), /SongSelect/);
});

test('words copied from a lyrics page are tidied', () => {
  const pasted = '12 Contributors\nHow Great Thou Art Lyrics\n[Verse 1: Choir]\nO Lord my God, when I\n  in awesome wonder\n\n\n\n[Chorus]\nThen sings my soul\nYou might also like\nHow great Thou art\n4Embed';
  const w = L.cleanLyrics(pasted);
  assert.equal(w, 'Verse 1\nO Lord my God, when I\nin awesome wonder\n\nChorus\nThen sings my soul\nHow great Thou art');
  assert.deepEqual(L.parseSections(w).map(s => s.label), ['Verse 1', 'Chorus']);
});

test('built-in hymn book is clean', () => {
  const { hymns } = require('../data/hymns.json');
  assert.ok(hymns.length >= 150, `${hymns.length} hymns`);
  const titles = new Set();
  for (const h of hymns) {
    assert.ok(h.title && !titles.has(h.title.toLowerCase()), `duplicate or empty title ${h.title}`);
    titles.add(h.title.toLowerCase());
    const secs = L.parseSections(h.words);
    assert.ok(secs.length >= 1, h.title);
    for (const s of secs) {
      assert.ok(s.label, `${h.title}: every part is labelled`);
      for (const line of s.text.split('\n')) assert.ok(line.length <= 70 && !/[|\\[\]{}^=<>%$\d]/.test(line), `${h.title}: "${line}"`);
    }
  }
  const ag = hymns.find(h => h.title === 'Amazing Grace');
  assert.equal(L.parseSections(ag.words)[0].text, 'Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see.');
});
