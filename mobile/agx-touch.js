/* AGX touch layer (v17)
   Single-finger taps/drags are NOT intercepted: noVNC's native input handles
   left click, drag and long-press exactly as designed.
   We only:
     - handle 2-finger pinch / pan (zoom),
     - draw the pointer 48 css px above the finger (visual only).
*/
(function () {
  'use strict';
  var OFFSET_CSS = 48;
  var pinch = null, pan = null;

  function rfb() { return (window.UI && window.UI.rfb) || window.rfb || null; }
  function canvasOf(r) {
    return (r && r._canvas) || document.querySelector('#noVNC_container canvas');
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* --- visual cursor offset only: never changes click coordinates --- */
  function patchCursor(r) {
    if (!r || !r._cursor || r._cursor.__agxPatched) return;
    var c = r._cursor;
    /* visual only: lift the drawn arrow above the finger */
    var orig = c._updatePosition.bind(c);
    c._updatePosition = function () {
      orig();
      var top = parseFloat(this._canvas.style.top) || 0;
      this._canvas.style.top = (top - OFFSET_CSS) + 'px';
    };
    c.__agxPatched = true;
  }

  function inject() {
    var r = rfb();
    var canvas = canvasOf(r);
    if (!r || !canvas || canvas.__agxTouch) return false;
    canvas.__agxTouch = true;
    patchCursor(r);

    function disp() { return r._display || null; }
    function syncClip() {
      var d = disp();
      if (!d || !d._fbWidth) return;
      var fit = canvas.getBoundingClientRect().width / d._fbWidth;
      var zoomed = (d.scale || 1) > fit * 1.05;
      if (r.clipViewport !== zoomed) r.clipViewport = zoomed;
    }
    function midCss(a, b) {
      var rect = canvas.getBoundingClientRect();
      return { x: clamp((a.clientX + b.clientX) / 2 - rect.left, 0, rect.width - 1),
               y: clamp((a.clientY + b.clientY) / 2 - rect.top, 0, rect.height - 1) };
    }
    function anchorScale(s0, d0, mid, dist) {
      var d = disp();
      if (!d) return;
      var vp = d._viewportLoc;
      var fbX = mid.x / (d.scale || 1) + vp.x;
      var fbY = mid.y / (d.scale || 1) + vp.y;
      var next = clamp(s0 * (dist / d0), 0.05, 8);
      d.scale = next;
      d.viewportChangePos(Math.round(fbX - mid.x / next) - vp.x,
                          Math.round(fbY - mid.y / next) - vp.y);
      syncClip();
    }

    /* Two-finger gestures are ours; anything with one finger falls through. */
    canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 2) return;
      var d = disp();
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      var a = e.touches[0], b = e.touches[1];
      var zoomed = (d.scale || 1) > (canvas.getBoundingClientRect().width / d._fbWidth) * 1.05;
      pinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
                s0: d.scale || 1, mid: midCss(a, b) };
      pan = zoomed ? { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } : null;
    }, { passive: false, capture: true });

    canvas.addEventListener('touchmove', function (e) {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault(); e.stopPropagation();
      var a = e.touches[0], b = e.touches[1];
      var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
      if (Math.abs(dist - pinch.d0) > 8) {
        anchorScale(pinch.s0, pinch.d0, pinch.mid, dist);
        pinch.d0 = dist;
        var d = disp();
        pinch.s0 = (d && d.scale) || pinch.s0;
        pinch.mid = midCss(a, b);
      } else if (pan) {
        var mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
        var s = (disp() && disp().scale) || 1;
        disp().viewportChangePos((pan.x - mx) / s, (pan.y - my) / s);
        pan.x = mx; pan.y = my;
      }
    }, { passive: false, capture: true });

    function endPinch(e) {
      if (!pinch) return;
      if (e.touches && e.touches.length > 0) return;
      pinch = null; pan = null;
    }
    canvas.addEventListener('touchend', endPinch, { passive: true, capture: true });
    canvas.addEventListener('touchcancel', endPinch, { passive: true, capture: true });

    /* double tap = right click (native single tap stays left click) */
    var last = 0, lx = 0, ly = 0;
    canvas.addEventListener('click', function (e) {
      var now = Date.now();
      if (now - last < 330 && Math.abs(e.clientX - lx) < 36 && Math.abs(e.clientY - ly) < 36) {
        last = 0;
        try { r._sendMouse(e.clientX, e.clientY, 4);
              setTimeout(function () { r._sendMouse(e.clientX, e.clientY, 0); }, 40); } catch (_) {}
        return;
      }
      last = now; lx = e.clientX; ly = e.clientY;
    }, true);

    return true;
  }

  var tries = 0;
  var id = setInterval(function () {
    tries++;
    if (inject() || tries > 400) clearInterval(id);
  }, 250);
})();
