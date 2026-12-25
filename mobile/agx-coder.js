/* AGX Coder Mobile: bottom dock + keys + zoom controls for noVNC */
(function () {
  'use strict';
  var UI_ = null;

  function rfb() { return (window.UI && window.UI.rfb) || window.rfb || null; }
  function canvas() {
    var r = rfb();
    return (r && r._canvas) || document.querySelector('#noVNC_container canvas');
  }
  function key(keysym, code) {
    var r = rfb();
    if (r && r.sendKey) r.sendKey(keysym, code);
  }
  var K = {
    esc: [0xff1b, 'Escape'], tab: [0xff09, 'Tab'], enter: [0xff0d, 'Enter'],
    up: [0xff52, 'ArrowUp'], down: [0xff54, 'ArrowDown'],
    left: [0xff51, 'ArrowLeft'], right: [0xff53, 'ArrowRight'],
    bksp: [0xff08, 'Backspace'], del: [0xffff, 'Delete'],
    ctrl: [0xffe3, 'ControlLeft'], alt: [0xffe9, 'AltLeft'],
    save: [0x73, 'KeyS'], pal: [0x70, 'KeyP'], term: [0x60, 'Backquote']
  };

  function click(id) {
    var el = document.getElementById(id);
    if (el) el.click();
  }

  function zoomBy(f) {
    var r = rfb();
    if (!r || !r._display) return;
    var d = r._display;
    d.scale = Math.max(0.1, Math.min(6, (d.scale || 1) * f));
  }

  function toggleArrows() {
    var a = document.getElementById('agx-arrows');
    if (a) a.classList.toggle('agx-show');
  }

  function toggleKeys() {
    var a = document.getElementById('agx-arrows');
    if (a && a.classList.contains('agx-show')) a.classList.remove('agx-show');
    click('noVNC_keyboard_button');
  }

  function sendCombo(list) {
    var r = rfb();
    if (!r || !r.sendKey) return;
    var mods = list.slice(0, -1), last = list[list.length - 1];
    mods.forEach(function (m) { r.sendKey(m[0], m[1], true); });
    r.sendKey(last[0], last[1], true);
    r.sendKey(last[0], last[1], false);
    mods.reverse().forEach(function (m) { r.sendKey(m[0], m[1], false); });
  }

  var svg = function (p) { return '<svg viewBox="0 0 24 24"><path d="' + p + '"/></svg>'; };

  function build() {
    if (document.getElementById('agx-dock')) return;
    var dock = document.createElement('div');
    dock.id = 'agx-dock';
    dock.innerHTML =
      '<button id="agx-b-keys" title="Teclado">' + svg('M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm2 4h2v2H5V9zm4 0h2v2H9V9zm4 0h2v2h-2V9zm4 0h2v2h-2V9zM5 13h2v2H5v-2zm4 0h10v2H9v-2z') + '<span>Teclado</span></button>' +
      '<button id="agx-b-arrows" title="Setas">' + svg('M12 2l4 4h-3v5h5V8l4 4-4 4v-3h-5v5h3l-4 4-4-4h3v-5H6v3l-4-4 4-4v3h5V6H8l4-4z') + '<span>Setas</span></button>' +
      '<button id="agx-b-esc" title="Esc">' + svg('M18 6L6 18M6 6l12 12') + '<span>Esc</span></button>' +
      '<button id="agx-b-run" class="agx-ok" title="Salvar">' + svg('M5 3h11l3 3v15H5z') + '<span>Salvar</span></button>' +
      '<button id="agx-b-pal" class="agx-accent" title="Comandos">' + svg('M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4z') + '<span>Cmd</span></button>';
    document.body.appendChild(dock);

    var arrows = document.createElement('div');
    arrows.id = 'agx-arrows';
    arrows.innerHTML =
      '<button data-k="up">↑</button>' +
      '<button data-k="del">✕</button>' +
      '<button data-k="bksp">⌫</button>' +
      '<button data-k="left">←</button>' +
      '<button data-k="down">↓</button>' +
      '<button data-k="right">→</button>';
    document.body.appendChild(arrows);

    document.getElementById('agx-b-keys').onclick = toggleKeys;
    document.getElementById('agx-b-arrows').onclick = toggleArrows;
    document.getElementById('agx-b-esc').onclick = function () { key(K.esc[0], K.esc[1]); };
    document.getElementById('agx-b-run').onclick = function () { sendCombo([K.ctrl, K.save]); };
    document.getElementById('agx-b-pal').onclick = function () {
      sendCombo([K.ctrl, K.pal]);
    };
    arrows.addEventListener('click', function (e) {
      var k = e.target && e.target.getAttribute('data-k');
      if (k) key(K[k][0], K[k][1]);
    });
  }

  /* swipe from left edge opens the native menu (clipboard/settings) */
  function edgeSwipe() {
    var x0 = null, y0 = 0;
    document.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      if (t.clientX > 24) return;
      x0 = t.clientX; y0 = t.clientY;
    }, { passive: true, capture: true });
    document.addEventListener('touchend', function (e) {
      if (x0 === null) return;
      var t = e.changedTouches[0];
      var dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
      var wasEdge = x0 !== null;
      x0 = null;
      if (wasEdge && dx > 60 && dy < 60) {
        var cb = document.getElementById('noVNC_clipboard_button');
        if (cb) cb.click();
      }
    }, { passive: true, capture: true });
  }

  function clearInputFocus() {
    document.addEventListener('pointerdown', function (e) {
      var t = e.target;
      if (t && t.tagName === 'CANVAS') {
        document.getElementById('noVNC_keyboardinput').blur();
      }
    }, true);
  }

  function init() {
    if (!window.UI || !UI.rfb) { setTimeout(init, 400); return; }
    build();
    edgeSwipe();
    clearInputFocus();
    document.documentElement.classList.add('agx-coder');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  setTimeout(init, 1500);
})();
