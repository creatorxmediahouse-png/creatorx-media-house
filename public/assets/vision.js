(function () {
function init(root) {
  if (root.__cxv) return; root.__cxv = true;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var rows = Array.prototype.slice.call(root.querySelectorAll('.cxv-row'));

  // One line per service. Hover previews it; click (or Enter/Space) keeps it selected.
  var pinned = null;
  function show(g) {
    if (g === null) root.removeAttribute('data-active'); else root.setAttribute('data-active', g);
    rows.forEach(function (r) {
      var on = g !== null && r.dataset.group === String(g);
      r.classList.toggle('is-active', on);
      r.setAttribute('aria-pressed', String(on && pinned !== null));
    });
  }
  rows.forEach(function (row) {
    row.addEventListener('mouseenter', function () { show(row.dataset.group); });
    function pick() { pinned = pinned === row.dataset.group ? null : row.dataset.group; show(pinned); }
    row.addEventListener('click', pick);
    row.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  root.querySelector('.cxv-list').addEventListener('mouseleave', function () { show(pinned); });

  // Start each line exactly level with the centre of its row (when the art sits beside the list)
  var list = root.querySelector('.cxv-list'), art = root.querySelector('.cxv-art');
  var curves = Array.prototype.slice.call(root.querySelectorAll('.cxv-curve'));
  function align() {
    var A = art.getBoundingClientRect(), L = list.getBoundingClientRect();
    var beside = A.left >= L.right - 1;
    // three lines per service: one at the row's centre, one just above, one just below
    curves.forEach(function (c, i) {
      var g = Math.floor(i / 3), side = i % 3 - 1;
      var y = 47.5 + g * 95 + side * 26;
      if (beside && A.height > 0) {
        var R = rows[g].getBoundingClientRect();
        y = ((R.top + R.height / 2 + side * R.height * 0.26) - A.top) / A.height * 380;
      }
      y = y.toFixed(1);
      c.setAttribute('d', 'M0 ' + y + ' C130 ' + y + ' 205 190 285 190');
    });
  }
  align();
  window.addEventListener('resize', align);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(align);

  if (reduce || !('IntersectionObserver' in window)) return;

  // The illustration and list enter at different scroll positions on phones.
  art.classList.add('cxv-art-armed');
  var artObserver = new IntersectionObserver(function (entries) {
    if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
    art.classList.replace('cxv-art-armed', 'cxv-art-play');
    artObserver.disconnect();
  }, { threshold: 0.1 });
  artObserver.observe(art);

  function countUp(el) {
    var target = parseFloat(el.dataset.count), dec = +(el.dataset.decimals || 0), suf = el.dataset.suffix || '';
    var t0 = null, dur = 1400;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = (target * e).toFixed(dec) + suf;
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // A tall stacked mobile section may never reach 25% viewport visibility.
  // Watch the list itself and trigger as soon as it enters the mobile viewport.
  var compact = window.matchMedia('(max-width: 900px), (pointer: coarse)').matches;
  root.classList.add('cxv-armed');
  var io = new IntersectionObserver(function (entries) {
    if (!entries[0].isIntersecting) return;
    io.disconnect();
    root.classList.add('cxv-play');
    Array.prototype.forEach.call(root.querySelectorAll('[data-count]'), function (el, i) {
      setTimeout(function () { countUp(el); }, 250 + i * 110);
    });
    setTimeout(function () { root.classList.add('cxv-done'); }, 3200);
  }, { threshold: compact ? 0 : 0.25 });
  io.observe(compact ? list : root);
}
function find() { var r = document.querySelector('.cxv'); if (r) { init(r); return true; } return false; }
if (!find()) { var mo = new MutationObserver(function () { if (find()) mo.disconnect(); }); mo.observe(document.documentElement, { childList: true, subtree: true }); }
})();
