/* AGX touch layer (v14)
   - 1 tap = left click, 2 quick taps = right click
   - 1 finger drag = move cursor, rendered 48 css px above the finger
   - 2 fingers = pinch zoom anchored at the midpoint
   - 2 finger drag = pan the zoomed viewport
   Coordinates follow noVNC's own model (css px -> display.absX/absY), so
   clicks and the cursor stay correct at any zoom level. */
(function () {
  'use strict';
  var DRIFT = 6;
  var DBL_MS = 320;
  var OFFSET_CSS = 48;      /* visual offset, css px, independent of zoom */

  function findRfb() {
    return (window.UI && window.UI.rfb) || window.rfb || null;
  }
  function canvasOf(rfb) {
    return (rfb && rfb._canvas) || document.querySelector('#noVNC_container canvas');
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function cssPos(canvas, clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    return {
      x: clamp(clientX - r.left, 0, r.width - 1),
      y: clamp(clientY - r.top, 0, r.height - 1)
    };
  }

  function inject() {
    var rfb = findRfb();
    var canvas = canvasOf(rfb);
    if (!rfb || !canvas || canvas.__agxTouch) return false;
    canvas.__agxTouch = true;
    canvas.style.touchAction = 'none';

    var start = 0, moved = false, down = false, lastMove = 0;
    var lastX = null, lastY = null;
    var pinch = null, twoDrag = null;
    var lastTapAt = 0, lastTapPos = null;

    function send(p, mask) { try { rfb._sendMouse(p.x, p.y, mask); } catch (_) {} }
    function clickAt(p, mask) {
      send(p, mask);
      setTimeout(function () { send(p, 0); }, 40);
    }
    function disp() { return rfb._display || null; }

    /* disable clipping while fitting, enable it when zoomed so panning works */
    function syncClip() {
      var d = disp();
      if (!d) return;
      var fit = d._fbWidth ? (canvas.getBoundingClientRect().width / d._fbWidth) : 1;
      var zoomed = (d.scale || 1) > fit * 1.05;
      if (rfb.clipViewport !== zoomed) rfb.clipViewport = zoomed;
    }

    function anchorScale(s0, dist0, midCss, dist) {
      var d = disp();
      if (!d) return;
      var vp = d._viewportLoc;
      var fbX = midCss.x / (d.scale || 1) + vp.x;
      var fbY = midCss.y / (d.scale || 1) + vp.y;
      var next = clamp(s0 * (dist / dist0), 0.05, 8);
      d.scale = next;
      var targetX = Math.round(fbX - midCss.x / next);
      var targetY = Math.round(fbY - midCss.y / next);
      d.viewportChangePos(targetX - vp.x, targetY - vp.y);
      syncClip();
    }

    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (e.touches.length === 2) {
        down = false;
        var d = disp();
        if (!d) return;
        var a = e.touches[0], b = e.touches[1];
        var midCss = cssPos(canvas, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        pinch = {
          d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
          s0: d.scale || 1,
          mid: midCss,
          lastMidX: (a.clientX + b.clientX) / 2,
          lastMidY: (a.clientY + b.clientY) / 2
        };
        twoDrag = (d.scale || 1) > ((canvas.getBoundingClientRect().width / d._fbWidth) * 1.05);
        return;
      }
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      start = Date.now(); moved = false; down = true; lastX = null; lastY = null;
      send(cssPos(canvas, t.clientX, t.clientY), 0);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && pinch) {
        e.preventDefault(); e.stopPropagation();
        var d = disp();
        if (!d) return;
        var a = e.touches[0], b = e.touches[1];
        var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
        if (Math.abs(dist - pinch.d0) > 12) {
          anchorScale(pinch.s0, pinch.d0, pinch.mid, dist);
          pinch.d0 = dist;
          pinch.s0 = d.scale;
          pinch.mid = cssPos(canvas, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
        } else if (twoDrag) {
          var mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
          var s = d.scale || 1;
          d.viewportChangePos((pinch.lastMidX - mx) / s, (pinch.lastMidY - my) / s);
          pinch.lastMidX = mx; pinch.lastMidY = my;
        }
        return;
      }
      if (!down || e.touches.length !== 1) return;
      e.preventDefault(); e.stopPropagation();
      var now = Date.now();
      if (now - lastMove < 16) return;
      lastMove = now;
      var t = e.touches[0];
      var p = cssPos(canvas, t.clientX, t.clientY);
      p.y = Math.max(0, p.y - OFFSET_CSS);
      if (lastX !== null && (Math.abs(t.clientX - lastX) + Math.abs(t.clientY - lastY) > DRIFT)) moved = true;
      lastX = t.clientX; lastY = t.clientY;
      send(p, 0);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchend', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (pinch) {
        if (e.touches.length === 0) { pinch = null; twoDrag = null; }
        return;
      }
      if (!down) return;
      down = false;
      var t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      if (Date.now() - start > 700 || moved) return;
      var p = cssPos(canvas, t.clientX, t.clientY);
      var now = Date.now();
      var near = lastTapPos &&
        Math.abs(t.clientX - lastTapPos.cx) < 32 && Math.abs(t.clientY - lastTapPos.cy) < 32;
      if (now - lastTapAt < DBL_MS && near) {
        lastTapAt = 0; lastTapPos = null;
        clickAt(p, 4);          /* right click */
      } else {
        lastTapAt = now; lastTapPos = { cx: t.clientX, cy: t.clientY };
        clickAt(p, 1);          /* left click */
      }
    }, { passive: false, capture: true });

    canvas.addEventListener('touchcancel', function () { down = false; pinch = null; twoDrag = null; }, { passive: true });
    return true;
  }

  var tries = 0;
  var id = setInterval(function () {
    tries++;
    if (inject() || tries > 400) clearInterval(id);
  }, 250);
})();
/* v14b: keep the native cursor overlay near the finger when zooming */
(function () {
  if (window.__agxCursorFix) return;
  window.__agxCursorFix = true;
  function rfb() { return (window.UI && window.UI.rfb) || window.rfb || null; }
  document.addEventListener('touchstart', function (e) {
    var r = rfb();
    if (!r || !r._cursor || !e.touches || e.touches.length !== 1) return;
    try { r._cursor.move(e.touches[0].clientX, e.touches[0].clientY - 48); } catch (_) {}
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', function (e) {
    var r = rfb();
    if (!r || !r._cursor || !e.touches || e.touches.length !== 1) return;
    try { r._cursor.move(e.touches[0].clientX, e.touches[0].clientY - 48); } catch (_) {}
  }, { passive: true, capture: true });
})();
