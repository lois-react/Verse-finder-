/*
 * Verse Finder – Bible engine: reference parser, word search and navigation.
 * Pure functions over the BIBLE array ([[bookName, [[verse, ...], ...]], ...]).
 * Loaded by the operator window (as window.VerseBible) and by the Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VerseBible = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

  const ALIASES = {
    gen:'Genesis',ge:'Genesis',gn:'Genesis',ex:'Exodus',exo:'Exodus',exod:'Exodus',lev:'Leviticus',lv:'Leviticus',num:'Numbers',nm:'Numbers',nu:'Numbers',
    deut:'Deuteronomy',dt:'Deuteronomy',de:'Deuteronomy',josh:'Joshua',jos:'Joshua',judg:'Judges',jdg:'Judges',jg:'Judges',rth:'Ruth',ru:'Ruth',
    '1sam':'1 Samuel','1sa':'1 Samuel','1sm':'1 Samuel','2sam':'2 Samuel','2sa':'2 Samuel','2sm':'2 Samuel',
    '1kgs':'1 Kings','1ki':'1 Kings','1kg':'1 Kings','2kgs':'2 Kings','2ki':'2 Kings','2kg':'2 Kings',
    '1chr':'1 Chronicles','1ch':'1 Chronicles','1chron':'1 Chronicles','2chr':'2 Chronicles','2ch':'2 Chronicles','2chron':'2 Chronicles',
    ezr:'Ezra',neh:'Nehemiah',est:'Esther',esth:'Esther',jb:'Job',ps:'Psalms',psa:'Psalms',psm:'Psalms',pss:'Psalms',psalm:'Psalms',
    prov:'Proverbs',pr:'Proverbs',prv:'Proverbs',eccl:'Ecclesiastes',ecc:'Ecclesiastes',eccles:'Ecclesiastes',qoh:'Ecclesiastes',
    song:'Song of Solomon',sos:'Song of Solomon',ss:'Song of Solomon',sng:'Song of Solomon',songofsongs:'Song of Solomon',songs:'Song of Solomon',canticles:'Song of Solomon',
    isa:'Isaiah',is:'Isaiah',jer:'Jeremiah',lam:'Lamentations',ezek:'Ezekiel',eze:'Ezekiel',ezk:'Ezekiel',dan:'Daniel',dn:'Daniel',hos:'Hosea',jl:'Joel',am:'Amos',
    obad:'Obadiah',ob:'Obadiah',jon:'Jonah',jnh:'Jonah',mic:'Micah',nah:'Nahum',hab:'Habakkuk',zeph:'Zephaniah',zep:'Zephaniah',hag:'Haggai',zech:'Zechariah',zec:'Zechariah',mal:'Malachi',
    matt:'Matthew',mt:'Matthew',mat:'Matthew',mk:'Mark',mrk:'Mark',mar:'Mark',lk:'Luke',luk:'Luke',jn:'John',jhn:'John',joh:'John',
    ac:'Acts',act:'Acts',rom:'Romans',ro:'Romans',rm:'Romans','1cor':'1 Corinthians','1co':'1 Corinthians','2cor':'2 Corinthians','2co':'2 Corinthians',
    gal:'Galatians',ga:'Galatians',eph:'Ephesians',phil:'Philippians',php:'Philippians',phl:'Philippians',col:'Colossians',
    '1thess':'1 Thessalonians','1th':'1 Thessalonians','1thes':'1 Thessalonians','2thess':'2 Thessalonians','2th':'2 Thessalonians','2thes':'2 Thessalonians',
    '1tim':'1 Timothy','1ti':'1 Timothy','2tim':'2 Timothy','2ti':'2 Timothy',tit:'Titus',phlm:'Philemon',philem:'Philemon',phm:'Philemon',
    heb:'Hebrews',jas:'James',jm:'James',jam:'James','1pet':'1 Peter','1pe':'1 Peter','1pt':'1 Peter','2pet':'2 Peter','2pe':'2 Peter','2pt':'2 Peter',
    '1jn':'1 John','1jo':'1 John','1jhn':'1 John','2jn':'2 John','2jo':'2 John','3jn':'3 John','3jo':'3 John',jud:'Jude',jude:'Jude',
    rev:'Revelation',re:'Revelation',rv:'Revelation',revelations:'Revelation'
  };

  const MAX_RESULTS = 150;

  // BIBLE: [[bookName, [[verse, ...], ...]], ...]. Other versions use the KJV's book names and
  // verse numbering; a verse the version leaves out is "".  opts.short labels slides ("BSB").
  function createBible(BIBLE, opts) {
    const SHORT = (opts && opts.short) || 'KJV';
    const NAMES = BIBLE.map(b => b[0]);
    const bookIdx = {};
    NAMES.forEach((n, i) => { bookIdx[norm(n)] = i; });
    for (const [k, v] of Object.entries(ALIASES)) bookIdx[k] = NAMES.indexOf(v);
    const normNames = NAMES.map(norm);

    function findBook(key) {
      if (!key) return -1;
      if (key in bookIdx) return bookIdx[key];
      if (key.replace(/^\d/, '').length < 2) return -1;
      let i = normNames.findIndex(n => n.startsWith(key));
      if (i >= 0) return i;
      if (!/^\d/.test(key)) i = normNames.findIndex(n => /^\d/.test(n) && n.slice(1).startsWith(key));
      return i;
    }

    // Returns {b,c,v1,v2,chapterOnly}, {b,[c],err}, or null when the text is not a reference.
    // ctx = {b,c}: the current chapter, used for "17" (verse) and "5:3" (chapter:verse) shortcuts.
    function parseRef(raw, ctx) {
      const s = String(raw).toLowerCase().trim().replace(/[\s:.,\-–—]+$/, '')
        .replace(/^(first|1st)\s+/, '1 ').replace(/^(second|2nd)\s+/, '2 ').replace(/^(third|3rd)\s+/, '3 ');
      const nm = s.match(/^(\d+)(?:\s*[:.\s]\s*(\d+))?(?:\s*[-–—]\s*(\d+))?$/);
      if (nm) {
        if (!ctx) return null;
        const b = ctx.b, chs = BIBLE[b][1];
        let c = ctx.c, v1 = +nm[1], v2 = nm[3] ? +nm[3] : 0;
        if (nm[2]) { c = +nm[1]; v1 = +nm[2]; }
        if (c < 1 || c > chs.length) return { b, err: `${NAMES[b]} has ${chs.length} chapters.` };
        const n = chs[c - 1].length;
        if (v1 < 1 || v1 > n) return { b, c, err: `${NAMES[b]} ${c} has ${n} verses.` };
        if (!v2 || v2 < v1) v2 = v1;
        if (v2 > n) v2 = n;
        return { b, c, v1, v2, chapterOnly: false };
      }
      const m = s.match(/^([123])?\s*([a-z][a-z.\s]*?)\.?\s*(\d+)?(?:\s*[:.\s,]\s*(\d+)(?:\s*[-–—]\s*(\d+))?)?$/);
      if (!m) return null;
      const b = findBook((m[1] || '') + norm(m[2]));
      if (b < 0) return null;
      const chs = BIBLE[b][1];
      let c = m[3] ? +m[3] : 1, v1 = m[4] ? +m[4] : 0, v2 = m[5] ? +m[5] : 0;
      if (chs.length === 1 && m[3] && !m[4] && +m[3] > 1) { v1 = +m[3]; c = 1; }
      if (c < 1 || c > chs.length) return { b, err: `${NAMES[b]} has ${chs.length} chapter${chs.length > 1 ? 's' : ''}.` };
      const n = chs[c - 1].length;
      if (v1 > n) return { b, c, err: `${NAMES[b]} ${c} has ${n} verses.` };
      const chapterOnly = !v1;
      if (!v1) v1 = 1;
      if (!v2 || v2 < v1) v2 = v1;
      if (v2 > n) v2 = n;
      return { b, c, v1, v2, chapterOnly };
    }

    // Flat lowercase index for word search — built once, when the Bible is loaded.
    const FLAT = [], FLATREF = [];
    BIBLE.forEach((bk, b) => bk[1].forEach((ch, c) => ch.forEach((t, v) => { FLAT.push(t.toLowerCase()); FLATREF.push([b, c + 1, v + 1]); })));

    function searchTerms(q) {
      return String(q).toLowerCase().replace(/["“”]/g, '').split(/\s+/).filter(Boolean);
    }
    function searchWords(q) {
      const terms = searchTerms(q);
      if (!terms.length) return [];
      const out = [];
      for (let i = 0; i < FLAT.length && out.length < MAX_RESULTS; i++) {
        const t = FLAT[i];
        if (t && terms.every(w => t.includes(w))) { const [b, c, v] = FLATREF[i]; out.push({ b, c, v1: v, v2: v }); }
      }
      return out;
    }

    const label = r => `${NAMES[r.b]} ${r.c}:${r.v1}${r.v2 > r.v1 ? '–' + r.v2 : ''}`;
    const chapter = (b, c) => BIBLE[b][1][c - 1];
    const missingNote = () => `This verse is not in the ${SHORT}.`;
    const verseText = (b, c, v) => BIBLE[b][1][c - 1][v - 1] || missingNote();

    // Slide payload: plain data, safe to send to the projection window.
    function slideData(r) {
      if (!r) return null;
      const vs = chapter(r.b, r.c), verses = [];
      for (let v = r.v1; v <= r.v2; v++) if (vs[v - 1] || r.v1 === r.v2) verses.push([v, vs[v - 1] || missingNote()]);
      return { ref: label(r), verses, tr: SHORT };
    }

    // Next / previous single verse, crossing chapter and book boundaries. null at the ends.
    function stepVerse(r, d) {
      let { b, c } = r, v = d > 0 ? r.v2 + 1 : r.v1 - 1;
      if (v > BIBLE[b][1][c - 1].length) { c++; v = 1; if (c > BIBLE[b][1].length) { b++; c = 1; if (b >= BIBLE.length) return null; } }
      if (v < 1) { c--; if (c < 1) { b--; if (b < 0) return null; c = BIBLE[b][1].length; } v = BIBLE[b][1][c - 1].length; }
      return { b, c, v1: v, v2: v };
    }

    // Verse 1 of the next / previous chapter, crossing book boundaries. null at the ends.
    function stepChapter(r, d) {
      let b = r.b, c = r.c + d;
      if (c > BIBLE[b][1].length) { b++; if (b >= BIBLE.length) return null; c = 1; }
      if (c < 1) { b--; if (b < 0) return null; c = BIBLE[b][1].length; }
      return { b, c, v1: 1, v2: 1 };
    }

    return { BIBLE, SHORT, NAMES, MAX_RESULTS, findBook, parseRef, searchWords, searchTerms, label, chapter, verseText, slideData, stepVerse, stepChapter };
  }

  const same = (a, b) => !!(a && b && a.b === b.b && a.c === b.c && a.v1 === b.v1 && a.v2 === b.v2);

  return { createBible, same, norm };
});
