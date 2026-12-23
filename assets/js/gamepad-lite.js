/*!
 * 28E Gamepad Lite — Unified Standalone Page Controller Engine
 * Supports PS / Xbox / Switch / Generic USB controllers for tv, wrapped, empezar & dclf-lanzamiento.
 */
(function () {
  'use strict';

  if (window.__28EGamepadLiteLoaded) return;
  window.__28EGamepadLiteLoaded = true;

  var STICK_DEADZONE = 0.38;
  var SCROLL_DEADZONE = 0.2;
  var NAV_REPEAT_MS = 185;
  var HUD_IDLE_MS = 4200;

  var LABELS = {
    ps: {
      confirm: '✕',
      back: '○',
      alt1: '□',
      alt2: '△',
      l1r1: 'L1/R1',
      l2r2: 'L2/R2',
      menu: 'Options',
      select: 'Share',
      dpad: 'D-Pad',
      dpadLR: '←/→',
      dpadUD: '↑/↓',
      stickR: 'R'
    },
    xbox: {
      confirm: 'A',
      back: 'B',
      alt1: 'X',
      alt2: 'Y',
      l1r1: 'LB/RB',
      l2r2: 'LT/RT',
      menu: 'Menu',
      select: 'View',
      dpad: 'D-Pad',
      dpadLR: '←/→',
      dpadUD: '↑/↓',
      stickR: 'RS'
    },
    switch: {
      confirm: 'A',
      back: 'B',
      alt1: 'Y',
      alt2: 'X',
      l1r1: 'L/R',
      l2r2: 'ZL/ZR',
      menu: '+',
      select: '−',
      dpad: 'D-Pad',
      dpadLR: '←/→',
      dpadUD: '↑/↓',
      stickR: 'R'
    },
    generic: {
      confirm: 'A',
      back: 'B',
      alt1: 'X',
      alt2: 'Y',
      l1r1: 'L/R',
      l2r2: 'L2/R2',
      menu: 'Start',
      select: 'Select',
      dpad: 'D-Pad',
      dpadLR: '←/→',
      dpadUD: '↑/↓',
      stickR: 'R'
    }
  };

  var state = {
    connected: false,
    activeMode: false,
    brand: 'ps',
    gamepadIndex: null,
    lastInputTime: 0,
    lastNavTime: 0,
    lastBtn: {},
    lastDir: '',
    scrollVelY: 0,
    focusedEl: null,
    config: null,
    hudTimer: null,
    toastTimer: null,
    cursorHidden: false,
    lastMouseX: null,
    lastMouseY: null,
    uiInjected: false,
    loopRunning: false
  };

  function detectBrand(id) {
    var s = String(id || '').toLowerCase();
    if (
      s.indexOf('057e') !== -1 ||
      s.indexOf('nintendo') !== -1 ||
      s.indexOf('pro controller') !== -1 ||
      s.indexOf('joy-con') !== -1 ||
      s.indexOf('switch') !== -1
    ) {
      return 'switch';
    }
    if (
      s.indexOf('054c') !== -1 ||
      s.indexOf('dualsense') !== -1 ||
      s.indexOf('dualshock') !== -1 ||
      s.indexOf('playstation') !== -1 ||
      s.indexOf('sony') !== -1
    ) {
      return 'ps';
    }
    if (
      s.indexOf('045e') !== -1 ||
      s.indexOf('xbox') !== -1 ||
      s.indexOf('xinput') !== -1
    ) {
      return 'xbox';
    }
    return 'generic';
  }

  function getMapping() {
    if (state.brand === 'switch') {
      return {
        confirm: 1,
        back: 0,
        alt1: 2,
        alt2: 3,
        l1: 4,
        r1: 5,
        l2: 6,
        r2: 7,
        select: 8,
        menu: 9
      };
    }
    return {
      confirm: 0,
      back: 1,
      alt1: 2,
      alt2: 3,
      l1: 4,
      r1: 5,
      l2: 6,
      r2: 7,
      select: 8,
      menu: 9
    };
  }

  function getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    var pads = navigator.getGamepads();
    if (!pads) return null;
    if (state.gamepadIndex !== null && pads[state.gamepadIndex]) {
      return pads[state.gamepadIndex];
    }
    for (var i = 0; i < pads.length; i++) {
      if (pads[i]) {
        state.gamepadIndex = i;
        return pads[i];
      }
    }
    return null;
  }

  function isPressed(pad, idx) {
    if (!pad || !pad.buttons || !pad.buttons[idx]) return false;
    var b = pad.buttons[idx];
    return Boolean(b.pressed || b.value > 0.5);
  }

  function pulseHaptic(ms, strong, weak) {
    try {
      var pad = getActiveGamepad();
      if (!pad) return;
      var act = pad.vibrationActuator;
      if (act && typeof act.playEffect === 'function') {
        act.playEffect('dual-rumble', {
          startDelay: 0,
          duration: ms || 38,
          strongMagnitude: strong == null ? 0.28 : strong,
          weakMagnitude: weak == null ? 0.14 : weak
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function injectUI() {
    if (state.uiInjected) return;
    if (!document.head || !document.body) return;
    state.uiInjected = true;

    var style = document.createElement('style');
    style.id = 'gpl-styles';
    style.textContent = [
      'html.gpl-cursor-hidden, html.gpl-cursor-hidden * { cursor: none !important; }',
      '.gpl-focus {',
      '  outline: 2px solid rgba(255, 255, 255, 0.92) !important;',
      '  outline-offset: 3px !important;',
      '  box-shadow: 0 0 0 5px rgba(255, 255, 255, 0.14), 0 10px 28px rgba(0, 0, 0, 0.35) !important;',
      '  transition: outline-offset 140ms cubic-bezier(0.22,1,0.36,1), box-shadow 140ms cubic-bezier(0.22,1,0.36,1) !important;',
      '}',
      '#gpl-toast {',
      '  position: fixed;',
      '  top: 20px;',
      '  left: 50%;',
      '  transform: translate3d(-50%, -18px, 0) scale(0.96);',
      '  z-index: 2147483000;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 9px 16px;',
      '  border-radius: 999px;',
      '  background: rgba(14, 14, 18, 0.86);',
      '  border: 1px solid rgba(255, 255, 255, 0.16);',
      '  color: rgba(255, 255, 255, 0.95);',
      '  font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;',
      '  letter-spacing: 0.01em;',
      '  backdrop-filter: blur(18px) saturate(150%);',
      '  -webkit-backdrop-filter: blur(18px) saturate(150%);',
      '  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: opacity 220ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      '#gpl-toast.is-visible {',
      '  opacity: 1;',
      '  transform: translate3d(-50%, 0, 0) scale(1);',
      '}',
      '#gpl-toast .gpl-dot {',
      '  width: 7px;',
      '  height: 7px;',
      '  border-radius: 999px;',
      '  background: #34d399;',
      '  flex-shrink: 0;',
      '}',
      '#gpl-toast.is-off .gpl-dot { background: #a1a1aa; }',
      '#gpl-hud {',
      '  position: fixed;',
      '  bottom: max(18px, env(safe-area-inset-bottom, 0px));',
      '  left: 50%;',
      '  transform: translate3d(-50%, 14px, 0);',
      '  z-index: 2147482999;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 12px;',
      '  padding: 7px 14px;',
      '  border-radius: 999px;',
      '  background: rgba(12, 12, 16, 0.78);',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  color: rgba(255, 255, 255, 0.9);',
      '  font: 500 11px/1 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;',
      '  backdrop-filter: blur(18px) saturate(140%);',
      '  -webkit-backdrop-filter: blur(18px) saturate(140%);',
      '  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  white-space: nowrap;',
      '  max-width: calc(100vw - 24px);',
      '  overflow: hidden;',
      '  transition: opacity 200ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1);',
      '}',
      '#gpl-hud.is-visible {',
      '  opacity: 1;',
      '  transform: translate3d(-50%, 0, 0);',
      '}',
      '#gpl-hud .gpl-item {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '}',
      '#gpl-hud .gpl-key {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  min-width: 19px;',
      '  height: 19px;',
      '  padding: 0 5px;',
      '  border-radius: 6px;',
      '  background: rgba(255, 255, 255, 0.14);',
      '  border: 1px solid rgba(255, 255, 255, 0.22);',
      '  color: #ffffff;',
      '  font-size: 10px;',
      '  font-weight: 700;',
      '  letter-spacing: 0.01em;',
      '}',
      '#gpl-hud .gpl-lbl {',
      '  color: rgba(255, 255, 255, 0.78);',
      '}',
      '@media (max-width: 520px) {',
      '  #gpl-hud { gap: 8px; padding: 6px 11px; font-size: 10px; }',
      '}'
    ].join('\n');
    document.head.appendChild(style);

    var toast = document.createElement('div');
    toast.id = 'gpl-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = '<span class="gpl-dot"></span><span class="gpl-toast-text"></span>';
    document.body.appendChild(toast);

    var hud = document.createElement('div');
    hud.id = 'gpl-hud';
    hud.setAttribute('aria-hidden', 'true');
    document.body.appendChild(hud);
  }

  function showToast(text, isConnected) {
    injectUI();
    var el = document.getElementById('gpl-toast');
    if (!el) return;
    el.classList.toggle('is-off', !isConnected);
    var txt = el.querySelector('.gpl-toast-text');
    if (txt) txt.textContent = text;
    el.classList.add('is-visible');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 2400);
  }

  function hideCursor() {
    if (state.cursorHidden) return;
    state.cursorHidden = true;
    document.documentElement.classList.add('gpl-cursor-hidden');
  }

  function showCursor() {
    if (!state.cursorHidden && !state.activeMode) return;
    state.cursorHidden = false;
    state.activeMode = false;
    document.documentElement.classList.remove('gpl-cursor-hidden');
    clearFocus();
    updateHUD();
  }

  function clearFocus() {
    if (state.focusedEl && state.focusedEl.classList) {
      state.focusedEl.classList.remove('gpl-focus');
    }
    state.focusedEl = null;
  }

  function setFocus(el, shouldScroll) {
    if (state.focusedEl === el) return el;
    if (state.focusedEl && state.focusedEl.classList) {
      state.focusedEl.classList.remove('gpl-focus');
    }
    state.focusedEl = el || null;
    if (state.focusedEl && state.focusedEl.classList) {
      state.focusedEl.classList.add('gpl-focus');
      if (shouldScroll !== false && typeof state.focusedEl.scrollIntoView === 'function') {
        try {
          state.focusedEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        } catch (e) {}
      }
    }
    return state.focusedEl;
  }

  function isVisible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    if (el.disabled || el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    var cur = el;
    while (cur && cur !== document.body) {
      if (cur.hidden) return false;
      if (cur.classList && cur.classList.contains('hidden')) return false;
      var st = window.getComputedStyle(cur);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
      cur = cur.parentElement;
    }
    var r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4;
  }

  function getFocusable(root, selector) {
    var base = root || document.body;
    var sel = selector || 'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [role="button"], [role="slider"], [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(base.querySelectorAll(sel)).filter(isVisible);
  }

  function moveFocus(root, dx, dy, selector) {
    var items = getFocusable(root, selector);
    if (!items.length) {
      clearFocus();
      return null;
    }
    if (!state.focusedEl || items.indexOf(state.focusedEl) === -1) {
      return setFocus(items[0], true);
    }
    var cur = state.focusedEl.getBoundingClientRect();
    var cx = cur.left + cur.width / 2;
    var cy = cur.top + cur.height / 2;
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      if (el === state.focusedEl) continue;
      var r = el.getBoundingClientRect();
      var tx = r.left + r.width / 2;
      var ty = r.top + r.height / 2;
      var vx = tx - cx;
      var vy = ty - cy;
      var primary = 0;
      var cross = 0;

      if (dx !== 0) {
        if ((dx > 0 && vx <= 4) || (dx < 0 && vx >= -4)) continue;
        primary = Math.abs(vx);
        cross = Math.abs(vy);
      } else if (dy !== 0) {
        if ((dy > 0 && vy <= 4) || (dy < 0 && vy >= -4)) continue;
        primary = Math.abs(vy);
        cross = Math.abs(vx);
      }

      var score = primary + cross * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best) {
      setFocus(best, true);
      pulseHaptic(18, 0.14, 0.08);
    }
    return best || state.focusedEl;
  }

  function getLabels() {
    return LABELS[state.brand] || LABELS.ps;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function updateHUD() {
    var hud = document.getElementById('gpl-hud');
    if (!hud) return;
    if (!state.activeMode || !state.config) {
      hud.classList.remove('is-visible');
      return;
    }
    if (performance.now() - state.lastInputTime > HUD_IDLE_MS) {
      hud.classList.remove('is-visible');
      return;
    }
    var prompts = typeof state.config.getPrompts === 'function'
      ? state.config.getPrompts(getLabels(), api)
      : [];
    if (!prompts || !prompts.length) {
      hud.classList.remove('is-visible');
      return;
    }
    hud.innerHTML = prompts.slice(0, 5).map(function (p) {
      return '<span class="gpl-item"><span class="gpl-key">' + escapeHtml(p.key) + '</span><span class="gpl-lbl">' + escapeHtml(p.label) + '</span></span>';
    }).join('');
    hud.classList.add('is-visible');
  }

  function activateInput(now) {
    state.activeMode = true;
    state.lastInputTime = now;
    hideCursor();
  }

  function fireAction(name) {
    if (!state.config || typeof state.config.onAction !== 'function') return;
    state.config.onAction(name, api);
  }

  function poll(now) {
    requestAnimationFrame(poll);
    var pad = getActiveGamepad();
    if (!pad) return;

    var detected = detectBrand(pad.id);
    if (!state.connected) {
      state.connected = true;
      state.brand = detected;
      injectUI();
      showToast('Mando detectado', true);
    } else if (state.brand !== detected) {
      state.brand = detected;
    }

    var map = getMapping();
    var anyBtn = false;
    var actionKeys = ['confirm', 'back', 'alt1', 'alt2', 'l1', 'r1', 'l2', 'r2', 'select', 'menu'];

    for (var i = 0; i < actionKeys.length; i++) {
      var k = actionKeys[i];
      var pressed = isPressed(pad, map[k]);
      var prev = Boolean(state.lastBtn[k]);
      if (pressed) anyBtn = true;
      if (pressed && !prev) {
        activateInput(now);
        fireAction(k);
        if (state.config && typeof state.config.onFocusSync === 'function') {
          state.config.onFocusSync(api);
        }
      }
      state.lastBtn[k] = pressed;
    }

    var dUp = isPressed(pad, 12);
    var dDown = isPressed(pad, 13);
    var dLeft = isPressed(pad, 14);
    var dRight = isPressed(pad, 15);
    var lx = (pad.axes && pad.axes[0]) || 0;
    var ly = (pad.axes && pad.axes[1]) || 0;
    var ry = (pad.axes && pad.axes[3]) || 0;

    var dx = 0;
    var dy = 0;
    if (dLeft) dx = -1;
    else if (dRight) dx = 1;
    else if (dUp) dy = -1;
    else if (dDown) dy = 1;
    else if (Math.abs(lx) > STICK_DEADZONE || Math.abs(ly) > STICK_DEADZONE) {
      if (Math.abs(lx) > Math.abs(ly)) dx = lx < 0 ? -1 : 1;
      else dy = ly < 0 ? -1 : 1;
    }

    if (dx !== 0 || dy !== 0) {
      anyBtn = true;
      activateInput(now);
      var dirKey = dx + ',' + dy;
      var repeatWait = dirKey !== state.lastDir ? 0 : NAV_REPEAT_MS;
      if (now - state.lastNavTime >= repeatWait) {
        state.lastNavTime = now;
        state.lastDir = dirKey;
        if (state.config && typeof state.config.onNav === 'function') {
          state.config.onNav(dx, dy, api);
        }
      }
    } else {
      state.lastDir = '';
    }

    // Right stick inertial scroll
    if (Math.abs(ry) > SCROLL_DEADZONE) {
      anyBtn = true;
      activateInput(now);
      var norm = (Math.abs(ry) - SCROLL_DEADZONE) / (1 - SCROLL_DEADZONE);
      var targetVel = Math.sign(ry) * Math.pow(norm, 1.35) * 18;
      state.scrollVelY += (targetVel - state.scrollVelY) * 0.35;
    } else {
      state.scrollVelY *= 0.82;
      if (Math.abs(state.scrollVelY) < 0.1) state.scrollVelY = 0;
    }

    if (Math.abs(state.scrollVelY) > 0.15) {
      if (state.config && typeof state.config.onScroll === 'function') {
        state.config.onScroll(state.scrollVelY, api);
      } else {
        window.scrollBy({ top: state.scrollVelY, left: 0, behavior: 'instant' });
      }
    }

    if (anyBtn) {
      state.lastInputTime = now;
    }

    updateHUD();
  }

  function bindGlobalEvents() {
    window.addEventListener('gamepadconnected', function (e) {
      var gp = e.gamepad;
      if (!gp) return;
      state.connected = true;
      state.gamepadIndex = gp.index;
      state.brand = detectBrand(gp.id);
      activateInput(performance.now());
      injectUI();
      showToast('Mando detectado', true);
      pulseHaptic(65, 0.42, 0.24);
      if (state.config && typeof state.config.onConnected === 'function') {
        state.config.onConnected(api);
      }
      updateHUD();
    });

    window.addEventListener('gamepaddisconnected', function () {
      state.connected = false;
      state.gamepadIndex = null;
      state.scrollVelY = 0;
      showCursor();
      injectUI();
      showToast('Mando desconectado', false);
    });

    window.addEventListener('mousemove', function (e) {
      if (!e.isTrusted) return;
      if (state.lastMouseX === null || state.lastMouseY === null) {
        state.lastMouseX = e.clientX;
        state.lastMouseY = e.clientY;
        return;
      }
      if (Math.hypot(e.clientX - state.lastMouseX, e.clientY - state.lastMouseY) > 10) {
        state.lastMouseX = e.clientX;
        state.lastMouseY = e.clientY;
        showCursor();
      }
    }, { passive: true });

    window.addEventListener('pointerdown', function (e) {
      if (!e.isTrusted) return;
      if (e.pointerType === 'mouse' || e.pointerType === 'touch') {
        showCursor();
      }
    }, { passive: true });

    window.addEventListener('blur', function () {
      showCursor();
    }, { passive: true });
  }

  var api = {
    init: function (config) {
      state.config = config || {};
      injectUI();
      if (!state.loopRunning) {
        state.loopRunning = true;
        bindGlobalEvents();
        requestAnimationFrame(poll);
      }
      return api;
    },
    getState: function () { return state; },
    getLabels: getLabels,
    getFocus: function () { return state.focusedEl; },
    setFocus: setFocus,
    clearFocus: clearFocus,
    isVisible: isVisible,
    getFocusable: getFocusable,
    moveFocus: moveFocus,
    pulse: pulseHaptic,
    toast: showToast,
    refreshHUD: updateHUD
  };

  window.GamepadLite28E = api;
})();
