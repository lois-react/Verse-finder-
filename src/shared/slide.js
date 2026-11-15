/*
 * Verse Finder – draws a slide into an element and sizes the text to fill it.
 * data = { ref: 'John 3:16', verses: [[16, 'For God so loved…']] }   (Bible)
 *      | { text: 'Amazing grace…\nThat saved…', footer: 'Amazing Grace' }   (songs and slides)
 *      | null.
 * Text is inserted with textContent, never as HTML.
 */
(function (root) {
  'use strict';

  function render(el, data, opts) {
    opts = opts || {};
    el.dataset.look = opts.look || 'night';
    el.dataset.blank = opts.blank ? '1' : '0';
    el.textContent = '';
    if (!data) {
      const idle = document.createElement('div');
      idle.className = 'idle';
      idle.textContent = opts.idle || '';
      el.appendChild(idle);
      return;
    }
    const box = document.createElement('div'); box.className = 'fitbox';
    const sc = document.createElement('div'); sc.className = 'sc';
    if (typeof data.text === 'string') {
      sc.classList.add('lyric');
      sc.textContent = data.text;
      box.appendChild(sc);
      if (data.footer) { const f = document.createElement('div'); f.className = 'rf'; f.textContent = data.footer; box.appendChild(f); }
      el.appendChild(box);
      fit(el);
      return;
    }
    const many = data.verses.length > 1;
    data.verses.forEach(([n, text], i) => {
      if (i) sc.appendChild(document.createTextNode(' '));
      if (many) { const sup = document.createElement('sup'); sup.textContent = n; sc.appendChild(sup); }
      sc.appendChild(document.createTextNode(text));
    });
    const rf = document.createElement('div'); rf.className = 'rf';
    rf.textContent = data.ref;
    const tr = document.createElement('span'); tr.textContent = data.tr || 'KJV'; rf.appendChild(tr);
    // Publisher versions must show their copyright line.
    if (data.copy) { const cp = document.createElement('div'); cp.className = 'cp'; cp.textContent = data.copy; rf.appendChild(cp); }
    box.appendChild(sc); box.appendChild(rf); el.appendChild(box);
    fit(el);
  }

  // Binary-search the largest font size that keeps the passage inside 84% of the height.
  function fit(el) {
    const box = el.querySelector('.fitbox'); if (!box) return;
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    let lo = 6, hi = Math.max(12, Math.min(W / 14, H / 7.5));
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2; box.style.fontSize = mid + 'px';
      if (box.offsetHeight <= H * 0.84) lo = mid; else hi = mid;
    }
    box.style.fontSize = lo + 'px';
  }

  root.VerseSlide = { render, fit };
})(self);
