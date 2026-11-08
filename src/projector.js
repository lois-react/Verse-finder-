'use strict';
// Projector window: shows whatever the operator sends. Keys pressed here are passed back to the operator.
(function () {
  const el = document.getElementById('slide');
  let state = { data: null, look: 'night', blank: false };

  function paint() { VerseSlide.render(el, state.data, { look: state.look, blank: state.blank, idle: '' }); }

  window.verseApp.onSlide(s => { state = s; paint(); });

  let rz;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(paint, 60); });
  if (document.fonts) document.fonts.ready.then(paint);

  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    window.verseApp.sendKey({ key: e.key, shift: e.shiftKey });
    e.preventDefault();
  });
  document.addEventListener('click', () => window.verseApp.sendKey({ key: 'ArrowRight', shift: false }));

  paint();
})();
