(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var NAV = 112;

  // Keep the pinned composition below the actual mobile navigation instead
  // of reserving the desktop header height on narrow screens.
  function navOffset() {
    if (window.innerWidth > 860) return 112;
    var nav = document.querySelector('#top .cxnavbar, .cxnavbar');
    if (!nav) return 64;
    var rect = nav.getBoundingClientRect();
    if (rect.bottom > 0 && rect.bottom < window.innerHeight * 0.35) {
      return Math.ceil(rect.bottom);
    }
    return Math.max(56, Math.min(96, nav.offsetHeight || 64));
  }
  var OPEN = [0.0, 0.12];
  var ENTER = [[0.08, 0.24], [0.24, 0.40], [0.40, 0.56], [0.56, 0.72]];
  var CLOSE = [0.76, 1.0];
  // Close in reverse order: file 04 first, then 03, 02 and 01.
  var REVERSE = [[0.94, 1.0], [0.88, 0.94], [0.82, 0.88], [0.76, 0.82]];
  var TILT = [-0.5, 0.45, -0.35, 0.3];
  var G = {}, E = {};

  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(p, r) { return clamp((p - r[0]) / (r[1] - r[0])); }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Always look nodes up live — the host page may re-render the section.
  function els() {
    var s = document.querySelector('.cxf');
    if (!s) return false;
    E.section = s;
    E.scene = document.getElementById('cxf-scene');
    E.rig = document.getElementById('cxf-rig');
    E.under = document.getElementById('cxf-under');
    E.cover = document.getElementById('cxf-cover');
    E.filesBox = document.getElementById('cxf-files');
    E.files = E.filesBox ? Array.prototype.slice.call(E.filesBox.querySelectorAll('.cxf-file')) : [];
    E.hint = document.getElementById('cxf-hint');
    E.railEl = document.getElementById('cxf-rail');
    E.rail = E.railEl ? Array.prototype.slice.call(E.railEl.children) : [];
    return !!(E.scene && E.rig && E.cover && E.filesBox);
  }

  // Clear inline animation state only when the visitor explicitly requests
  // reduced motion; touch devices keep the same scroll-driven sequence.
  var staticScene = null;
  function clearAnimatedStyles() {
    if (!els() || staticScene === E.scene) return;
    staticScene = E.scene;
    E.rig.style.removeProperty('transform');
    if (E.under) E.under.style.removeProperty('transform');
    E.cover.style.removeProperty('transform');
    E.filesBox.style.removeProperty('top');
    E.files.forEach(function (f) {
      f.style.removeProperty('transform');
      f.style.removeProperty('--shade');
      f.style.removeProperty('visibility');
      f.style.removeProperty('z-index');
      f.inert = false;
    });
    if (E.hint) E.hint.style.removeProperty('opacity');
    if (E.railEl) E.railEl.style.removeProperty('opacity');
  }

  function measure() {
    if (!els()) return;
    if (reduce.matches) { clearAnimatedStyles(); return; }
    staticScene = null;
    NAV = navOffset();
    var V = E.scene.clientHeight - NAV;
    var narrow = window.innerWidth < 600;
    var bar = 24, m = 20;
    var tabRoom = parseFloat(getComputedStyle(E.rig).paddingTop) || 40;
    var H = E.rig.offsetHeight;
    var fileHeights = E.files.map(function (f) { return f.offsetHeight; });
    var fileH = Math.max.apply(null, fileHeights.concat([E.filesBox.offsetHeight]));
    var peek = narrow ? 34 : 54;
    var peekRoom = peek * 3 + 14;
    var overlap = 26;
    // Keep the full-stack height for scale fitting only. The folder flap itself
    // follows the bottom edge of the currently exposed sheet during playback.
    var foldOpen = peekRoom + fileH - overlap - tabRoom;
    var hiddenStart = Math.min(0, tabRoom + E.cover.offsetHeight - fileH - peekRoom - 14);
    var baseFold = Math.max(0, peekRoom - tabRoom - 10);
    var coverShow = Math.min(H - tabRoom, narrow ? 250 : 320);
    var sC = Math.min(1, (V - bar - 2 * m) / H);
    var yC = Math.max(m, (V - bar - H * sC) / 2);
    var sO = Math.min(sC, (V - bar - m) / (foldOpen + tabRoom + coverShow));
    G = { peek: peek, peekRoom: peekRoom, tabRoom: tabRoom, overlap: overlap, fileHeights: fileHeights, foldOpen: foldOpen, hiddenStart: hiddenStart, baseFold: baseFold, sC: sC, sO: sO, yC: NAV + yC, yO: NAV + m * 0.5 };
    E.filesBox.style.top = peekRoom + 'px';
  }

  function progress() {
    var total = E.section.offsetHeight - E.scene.offsetHeight;
    if (total <= 0) return 0;
    return clamp(-E.section.getBoundingClientRect().top / total);
  }

  var ticking = false, lastScene = null;
  function render() {
    ticking = false;
    if (!els()) return;
    if (reduce.matches) { clearAnimatedStyles(); return; }
    staticScene = null;
    if (E.scene !== lastScene || G.sC == null) { lastScene = E.scene; measure(); }
    var p = progress();
    var o = ease(seg(p, OPEN)) * (1 - ease(seg(p, CLOSE)));
    var s = lerp(G.sC, G.sO, o);
    var y = lerp(G.yC, G.yO, o);
    E.rig.style.transform = 'translate(-50%, ' + y.toFixed(1) + 'px) scale(' + s.toFixed(4) + ')';

    var e = ENTER.map(function (r) { return ease(seg(p, r)); });
    // Retract sheets one at a time from the back of the stack.
    e = e.map(function (value, i) { return value * (1 - ease(seg(p, REVERSE[i]))); });
    var start = G.hiddenStart;
    var active = -1;
    var exposedBottom = 0;
    E.files.forEach(function (f, i) {
      var depth = 0;
      for (var j = i + 1; j < e.length; j++) depth += e[j];
      var ty = (1 - e[i]) * start - depth * G.peek;
      var sc = 1 - depth * 0.035;
      var rot = window.innerWidth < 600 ? 0 : TILT[i] + (1 - e[i]) * 2.5;
      f.style.transform = 'translateY(' + ty.toFixed(1) + 'px) scale(' + sc.toFixed(4) + ') rotate(' + rot.toFixed(2) + 'deg)';
      f.style.setProperty('--shade', Math.min(depth * .12, .36).toFixed(3));
      f.style.visibility = e[i] > .001 ? 'visible' : 'hidden';
      f.style.zIndex = i + 1;
      f.inert = depth > .5 || e[i] < .5;
      if (e[i] > .5) active = i;
      if (e[i] > .001) {
        var bottom = G.peekRoom + ty + G.fileHeights[i] * sc;
        exposedBottom = Math.max(exposedBottom, bottom);
      }
    });

    // Align the folder cover to the bottom edge of the sheets currently on
    // screen. This avoids a giant gap when the active page is shorter than
    // the tallest of the four case files.
    var fold = Math.max(G.baseFold * o, exposedBottom > 0 ? exposedBottom - G.overlap - G.tabRoom : 0);
    fold = Math.min(G.foldOpen, fold);
    if (E.under) E.under.style.transform = 'translateY(' + fold.toFixed(1) + 'px)';
    E.cover.style.transform = 'translateY(' + fold.toFixed(1) + 'px)';
    if (E.hint) E.hint.style.opacity = (1 - seg(p, [0, 0.05])).toFixed(3);
    if (E.railEl) E.railEl.style.opacity = o.toFixed(3);
    E.rail.forEach(function (li, i) { li.classList.toggle('is-on', i === active); });
  }

  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(render); } }

  function scrollToFile(i) {
    if (!els()) return;
    if (reduce.matches) { E.files[i] && E.files[i].scrollIntoView({ block: 'start', behavior: 'auto' }); return; }
    var total = E.section.offsetHeight - E.scene.offsetHeight;
    var top = E.section.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (ENTER[i][1] + 0.01) * total, behavior: 'smooth' });
  }

  document.addEventListener('click', function (ev) {
    var card = ev.target.closest && ev.target.closest('.cxf-card');
    if (card) { scrollToFile(+card.dataset.file); return; }
    var cmp = ev.target.closest && ev.target.closest('#cxf-compare');
    if (cmp) { ev.preventDefault(); scrollToFile(0); }
  });

  function refresh() { measure(); render(); }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', refresh);
  if (reduce.addEventListener) reduce.addEventListener('change', refresh);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(refresh);
    var watch = function () { if (els()) { ro.disconnect(); ro.observe(E.cover); ro.observe(E.filesBox); } };
    watch(); setInterval(function () { if (E.scene !== lastScene) watch(); }, 1000);
  }
  refresh(); setTimeout(refresh, 300); setTimeout(refresh, 1200);
})();
