/*
 * Verse Finder – Bible versions fetched from API.Bible (NKJV, NIV, AMP… with the church's key).
 * Wraps the KJV engine: references, verse counts and word search come from the KJV; the text
 * shown comes from the online version, one chapter at a time, kept in memory only.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VerseOnline = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // USFM book codes, in the KJV's order.
  const USFM = ['GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO', 'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
    'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV'];

  // API.Bible chapter text: "     [1] In the beginning… [2] Now the earth…" → { 1: 'In the beginning…', 2: … }
  function parseChapterText(content) {
    const out = {};
    const parts = String(content || '').replace(/¶/g, '').split(/\[(\d+)(?:-\d+)?\]/);
    for (let i = 1; i < parts.length; i += 2) {
      const n = +parts[i];
      const text = (parts[i + 1] || '').replace(/\s+/g, ' ').trim();
      if (n && text) out[n] = out[n] ? out[n] + ' ' + text : text;
    }
    return out;
  }

  // kjv: KJV engine from VerseBible.createBible.  v: { id, short, name }.
  // fetchChapter(bibleId, chapterId) → Promise<{ content, copyright } | { error }>.
  // onLoaded(b, c) is called when a chapter arrives (or fails), so the screen can redraw.
  function createOnlineEngine(kjv, v, fetchChapter, onLoaded) {
    const SHORT = v.short || v.name;
    const BIBLE = kjv.BIBLE.map(([name, chs]) => [name, chs.map(vs => new Array(vs.length).fill(''))]);
    const state = new Map();   // "b.c" → 'loading' | 'ok' | 'key' | 'offline'
    let copyright = '';

    function ensure(b, c) {
      const k = b + '.' + c;
      const st = state.get(k);
      if (st) return;                         // loaded, loading, or failed (retry() clears a failure)
      state.set(k, 'loading');
      Promise.resolve(fetchChapter(v.id, `${USFM[b]}.${c}`)).then(r => {
        if (!r || r.error) { state.set(k, r && r.error === 'key' ? 'key' : 'offline'); return; }
        const verses = parseChapterText(r.content);
        const arr = BIBLE[b][1][c - 1];
        for (let i = 0; i < arr.length; i++) arr[i] = verses[i + 1] || '';
        if (r.copyright) copyright = r.copyright;
        state.set(k, 'ok');
      }, () => state.set(k, 'offline')).then(() => onLoaded && onLoaded(b, c));
    }
    function status(b, c) { return state.get(b + '.' + c) || 'none'; }
    function placeholder(b, c) {
      const st = status(b, c);
      if (st === 'key') return `Could not load the ${SHORT}: the API.Bible key was not accepted.`;
      if (st === 'offline') return `Could not load the ${SHORT}. Check the internet connection, then pick the verse again.`;
      return 'Loading…';
    }
    function retryIfFailed(b, c) { const st = status(b, c); if (st === 'offline' || st === 'key') state.delete(b + '.' + c); }

    function verseText(b, c, n) {
      ensure(b, c);
      if (status(b, c) !== 'ok') return placeholder(b, c);
      return BIBLE[b][1][c - 1][n - 1] || `This verse is not in the ${SHORT}.`;
    }
    function slideData(r) {
      if (!r) return null;
      ensure(r.b, r.c);
      const ok = status(r.b, r.c) === 'ok';
      const verses = [];
      for (let n = r.v1; n <= r.v2; n++) {
        const t = ok ? BIBLE[r.b][1][r.c - 1][n - 1] : '';
        if (!ok) { verses.push([n, placeholder(r.b, r.c)]); break; }
        if (t || r.v1 === r.v2) verses.push([n, t || `This verse is not in the ${SHORT}.`]);
      }
      return { ref: kjv.label(r), verses, tr: SHORT, copy: ok ? copyright : '', pending: !ok };
    }

    return Object.assign({}, kjv, {
      BIBLE, SHORT, online: true, ensure, status, verseText, slideData,
      // Called when the operator picks a verse again: a chapter that failed is fetched again.
      retry: (b, c) => { retryIfFailed(b, c); ensure(b, c); },
      // Word search uses the KJV wording to find verses (searching online would use up the key's monthly allowance).
      searchNote: `Word search finds verses using the KJV wording; they are shown in the ${SHORT}.`,
      copyright: () => copyright,
    });
  }

  return { USFM, parseChapterText, createOnlineEngine };
});
