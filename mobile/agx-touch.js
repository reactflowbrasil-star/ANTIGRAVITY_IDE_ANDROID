/* AGX touch layer (v15)
   Clicks are dispatched as real MouseEvents on the noVNC canvas, so noVNC's
   own coordinate conversion is always used (works at any zoom/scale).

   - 1 tap           -> left click
   - 2 quick taps    -> right click
   - 1 finger drag   -> cursor follows finger (drawn 48 css px above it)
   - 2 fingers pinch -> zoom anchored at the midpoint
   - 2 finger drag   -> pan when zoomed
*/
(function () {
  'use strict';
  var DRIFT = 7;
  var DBL_MS = 340;
  var OFFSET_CSS = 48;
  var lastTapAt = 0, lastTapX = 0, lastTapY = 0;

  function rfb() { return (window.UI && window.UI.rfb) || window.rfb || null; }
  function canvasOf(r) {
    return (r && r._canvas) || document.querySelector('#noVNC_container canvas');
  }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function fire(canvas, type, x, y, button, buttons) {
    var ev = new MouseEvent(type, {
      clientX: x, clientY: y, screenX: x, screenY: y,
      button: button || 0, buttons: buttons || 0,
      bubbles: true, cancelable: true, view: window, composed: true
    });
    canvas.dispatchEvent(ev);
  }
  function moveTo(canvas, ev, offset) {
    var r = canvas.getBoundingClientRect();
    var x = clamp(ev.clientX, r.left, r.right - 1);
    var y = clamp(ev.clientY - (offset || 0), r.top, r.bottom - 1);
    fire(canvas, 'mousemove', x, y, 0, 0);
    return { x: ev.clientX, y: ev.clientY };
  }
  function clickAt(canvas, cx, cy, right) {
    var r = canvas.getBoundingClientRect();
    var x = clamp(cx, r.left, r.right - 1);
    var y = clamp(cy, r.top, r.bottom - 1);
    var btn = right ? 2 : 0;
    var mask = right ? 2 : 1;
    fire(canvas, 'mousemove', x, y, 0, 0);
    fire(canvas, 'mousedown', x, y, btn, mask);
    fire(canvas, 'mouseup', x, y, btn, 0);
    fire(canvas, 'click', x, y, btn, 0);
  }

  function inject() {
    var r = rfb();
    var canvas = canvasOf(r);
    if (!r || !canvas || canvas.__agxTouch) return false;
    canvas.__agxTouch = true;
    canvas.style.touchAction = 'none';

    var down = false, moved = false, startX = 0, startY = 0, startT = 0;
    var pinch = null, pan = null, lastMove = 0;

    function disp() { return r._display || null; }
    function syncClip() {
      var d = disp();
      if (!d || !d._fbWidth) return;
      var fit = canvas.getBoundingClientRect().width / d._fbWidth;
      var zoomed = (d.scale || 1) > fit * 1.05;
      if (r.clipViewport !== zoomed) r.clipViewport = zoomed;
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
    function midCss(a, b) {
      var r = canvas.getBoundingClientRect();
      return { x: clamp((a.clientX + b.clientX) / 2 - r.left, 0, r.width - 1),
               y: clamp((a.clientY + b.clientY) / 2 - r.top, 0, r.height - 1) };
    }

    canvas.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (e.touches.length === 2) {
        down = false;
        var d = disp();
        if (!d) return;
        var a = e.touches[0], b = e.touches[1];
        var zoomed = (d.scale || 1) > (canvas.getBoundingClientRect().width / d._fbWidth) * 1.05;
        pinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
                  s0: d.scale || 1, mid: midCss(a, b) };
        pan = zoomed ? { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 } : null;
        return;
      }
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      down = true; moved = false; startX = t.clientX; startY = t.clientY; startT = Date.now();
      moveTo(canvas, t, OFFSET_CSS);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchmove', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (e.touches.length === 2 && pinch) {
        var a = e.touches[0], b = e.touches[1];
        var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
        if (Math.abs(dist - pinch.d0) > 10) {
          anchorScale(pinch.s0, pinch.d0, pinch.mid, dist);
          pinch.d0 = dist;
          pinch.s0 = (disp() && disp().scale) || pinch.s0;
          pinch.mid = midCss(a, b);
        } else if (pan) {
          var mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
          var s = (disp() && disp().scale) || 1;
          disp().viewportChangePos((pan.x - mx) / s, (pan.y - my) / s);
          pan.x = mx; pan.y = my;
        }
        return;
      }
      if (!down || e.touches.length !== 1) return;
      var now = Date.now();
      if (now - lastMove < 16) return;
      lastMove = now;
      var t = e.touches[0];
      if (Math.abs(t.clientX - startX) + Math.abs(t.clientY - startY) > DRIFT) moved = true;
      moveTo(canvas, t, OFFSET_CSS);
    }, { passive: false, capture: true });

    canvas.addEventListener('touchend', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (pinch) { if (e.touches.length === 0) { pinch = null; pan = null; } return; }
      if (!down) return;
      down = false;
      if (moved || Date.now() - startT > 650) return;
      var t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      var now = Date.now();
      var near = Math.abs(t.clientX - lastTapX) < 36 && Math.abs(t.clientY - lastTapY) < 36;
      if (now - lastTapAt < DBL_MS && near) {
        lastTapAt = 0;
        clickAt(canvas, t.clientX, t.clientY, true);
      } else {
        lastTapAt = now; lastTapX = t.clientX; lastTapY = t.clientY;
        clickAt(canvas, t.clientX, t.clientY, false);
      }
    }, { passive: false, capture: true });

    canvas.addEventListener('touchcancel', function () { down = false; pinch = null; pan = null; },
      { passive: true });
    return true;
  }

  var tries = 0;
  var id = setInterval(function () {
    tries++;
    if (inject() || tries > 400) clearInterval(id);
  }, 250);
})();
