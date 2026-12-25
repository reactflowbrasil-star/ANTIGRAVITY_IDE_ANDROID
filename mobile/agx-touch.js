/* AGX touch layer
   - 1 finger: cursor follows finger (rendered above it) + tap = click
   - 2 fingers: pinch zoom implemented inside noVNC (changes display.scale),
     so it works regardless of browser pinch-zoom support. */
(function () {
  'use strict';
  var DRIFT = 6;
  var LONG_MS = 550;
  var OFFSET_Y = 56;      /* device px above the finger */

  function findRfb() {
    return (window.UI && window.UI.rfb) || window.rfb || null;
  }
  function canvasOf(rfb) {
    return (rfb && rfb._canvas) || document.querySelector('#noVNC_container canvas');
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function toViewport(canvas, cx, cy) {
    /* CSS px inside canvas -> viewport px (what rfb._sendMouse expects) */
    var r = canvas.getBoundingClientRect();
    var x = (cx - r.left);
    var y = (cy - r.top);
    return { x: Math.round(x), y: Math.round(y - OFFSET_Y * (canvas.width / (r.width || canvas.width))) };
  }

  function inject() {
    var rfb = findRfb();
    var canvas = canvasOf(rfb);
    if (!rfb || !canvas || canvas.__agxTouch) return false;
    canvas.__agxTouch = true;
    canvas.style.touchAction = 'none';

    var start = 0, moved = false, down = false, lastMove = 0, lastX = null, lastY = null;
    var pinch = null;

    function send(p, mask) {
      try { rfb._sendMouse(p.x, p.y, mask); } catch (_) {}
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
      start = Date.now(); moved = false; down = true; lastX = null; lastY = null;
      var t = e.touches[0];
      send(toViewport(canvas, t.clientX, t.clientY), 0);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault(); e.stopPropagation();
        var d = rfb._display;
        if (!d) return;
        var a = e.touches[0], b = e.touches[1];
        var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
        var f = dist / pinch.dist;
        var next = clamp(pinch.scale0 * f, 0.10, 8);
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
      var held = Date.now() - start;
      var t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      if (held < LONG_MS && !moved) {
        var p = toViewport(canvas, t.clientX, t.clientY);
        send(p, 1);
        setTimeout(function () { send(p, 0); }, 30);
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
