/* AGX touch layer
   - 1 finger drag: cursor follows finger (offset above it)
   - 1 tap: left click
   - 2 quick taps: right click at that point
   - 2 fingers: pinch zoom (display.scale) */
(function () {
  'use strict';
  var DRIFT = 6;
  var TAP_MS = 300;
  var DBL_MS = 320;
  var OFFSET_Y = 56;
  var lastTapAt = 0;

  function findRfb() {
    return (window.UI && window.UI.rfb) || window.rfb || null;
  }
  function canvasOf(rfb) {
    return (rfb && rfb._canvas) || document.querySelector('#noVNC_container canvas');
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function toViewport(canvas, cx, cy) {
    var r = canvas.getBoundingClientRect();
    var k = canvas.width / (r.width || canvas.width);
    return { x: Math.round(cx - r.left), y: Math.round(cy - r.top - OFFSET_Y * k) };
  }

  function inject() {
    var rfb = findRfb();
    var canvas = canvasOf(rfb);
    if (!rfb || !canvas || canvas.__agxTouch) return false;
    canvas.__agxTouch = true;
    canvas.style.touchAction = 'none';

    var start = 0, moved = false, down = false, lastMove = 0;
    var lastX = null, lastY = null, pinch = null, lastTapPos = null;

    function send(p, mask) { try { rfb._sendMouse(p.x, p.y, mask); } catch (_) {} }
    function clickAt(p, mask) {
      send(p, mask);
      setTimeout(function () { send(p, 0); }, 40);
    }

    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (e.touches.length === 2) {
        down = false;
        var d = rfb._display;
        if (!d) return;
        var a = e.touches[0], b = e.touches[1];
        pinch = {
          dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
          scale0: d.scale || 1
        };
        return;
      }
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      start = Date.now(); moved = false; down = true; lastX = null; lastY = null;
      send(toViewport(canvas, t.clientX, t.clientY), 0);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault(); e.stopPropagation();
        var d = rfb._display;
        if (!d) return;
        var a = e.touches[0], b = e.touches[1];
        var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
        var next = clamp(pinch.scale0 * (dist / pinch.dist), 0.1, 8);
        if (Math.abs(next - d.scale) > 1e-4) d.scale = next;
        return;
      }
      if (!down || e.touches.length !== 1) return;
      e.preventDefault(); e.stopPropagation();
      var now = Date.now();
      if (now - lastMove < 16) return;
      lastMove = now;
      var t = e.touches[0];
      var p = toViewport(canvas, t.clientX, t.clientY);
      if (lastX !== null && (Math.abs(t.clientX - lastX) + Math.abs(t.clientY - lastY) > DRIFT)) moved = true;
      lastX = t.clientX; lastY = t.clientY;
      send(p, 0);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchend', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (pinch) { if (e.touches.length === 0) pinch = null; return; }
      if (!down) return;
      down = false;
      var t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      var held = Date.now() - start;
      var p = toViewport(canvas, t.clientX, t.clientY);
      if (held > 600) return;              /* long press: nothing (future menu) */
      if (moved) return;                   /* drag: no click */
      var now = Date.now();
      var near = lastTapPos &&
        Math.abs(t.clientX - lastTapPos.cx) < 30 && Math.abs(t.clientY - lastTapPos.cy) < 30;
      if (now - lastTapAt < DBL_MS && near) {
        /* second tap -> right click */
        lastTapAt = 0; lastTapPos = null;
        clickAt(p, 4);
      } else {
        lastTapAt = now; lastTapPos = { cx: t.clientX, cy: t.clientY };
        clickAt(p, 1);
      }
    }, { passive: false, capture: true });

    canvas.addEventListener('touchcancel', function () { down = false; pinch = null; }, { passive: true });
    return true;
  }

  var tries = 0;
  var id = setInterval(function () {
    tries++;
    if (inject() || tries > 400) clearInterval(id);
  }, 250);
})();
