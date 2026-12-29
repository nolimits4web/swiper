// `swipeHandler` is a CSS selector or an HTMLElement. The element form used to be ignored,
// so a drag from anywhere in the slider moved it.
import assert from 'node:assert/strict';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set(['Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'ShadowRoot']);
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window' && !FORCE.has(key)) continue;
  try {
    globalThis[key] = win[key];
  } catch {
    // Some Node globals are read-only.
  }
}
globalThis.window = win;

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

let passed = 0;
let failed = 0;

// Mounts a slider, drags it 100px to the left from `from`, and returns how far it moved.
function drag({ handler, from }) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `
    <div class="swiper-wrapper">
      <div class="swiper-slide">
        <div class="handle"><span class="icon"></span></div>
        <p class="text"></p>
        <div class="card"></div>
      </div>
      <div class="swiper-slide"></div>
    </div>`;
  document.body.appendChild(el);
  const shadow = el.querySelector('.card').attachShadow({ mode: 'open' });
  shadow.innerHTML = '<div class="shadow-handle"></div><p class="shadow-text"></p>';
  const find = (selector) => el.querySelector(selector) || shadow.querySelector(selector);

  const swiper = new Swiper(el, {
    width: 300,
    height: 200,
    resizeObserver: false,
    swipeHandler: typeof handler === 'function' ? handler(find) : handler,
  });
  const fire = (target, type, x) => {
    const event = new win.PointerEvent(type, {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: x,
      clientY: 10,
    });
    Object.defineProperties(event, { pageX: { value: x }, pageY: { value: 10 } });
    // Browsers show listeners outside a shadow root its host as the target; happy-dom does not.
    const root = target.getRootNode();
    if (root.host) Object.defineProperty(event, 'target', { value: root.host });
    target.dispatchEvent(event);
  };
  const target = find(from);
  const start = swiper.translate;
  fire(target, 'pointerdown', 200);
  fire(target, 'pointermove', 190);
  fire(target, 'pointermove', 100);
  const moved = swiper.translate - start;
  fire(target, 'pointerup', 100);
  swiper.destroy();
  document.body.innerHTML = '';
  return moved;
}

function check(label, options, shouldMove) {
  try {
    const moved = drag(options);
    assert.equal(moved < 0, shouldMove, `slider moved by ${moved}px`);
    passed += 1;
    console.log(`  ok  ${label}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL  ${label}: ${err.message}`);
  }
}

const handle = (find) => find('.handle');
const shadowHandle = (find) => find('.shadow-handle');

check('no handler: drags from anywhere', { handler: null, from: '.text' }, true);
check('selector: drags from the handler', { handler: '.handle', from: '.icon' }, true);
check('selector: ignores the rest', { handler: '.handle', from: '.text' }, false);
check('element: drags from the handler', { handler: handle, from: '.handle' }, true);
check('element: drags from its child', { handler: handle, from: '.icon' }, true);
check('element: ignores the rest', { handler: handle, from: '.text' }, false);
check('element in shadow DOM: drags', { handler: shadowHandle, from: '.shadow-handle' }, true);
check(
  'element in shadow DOM: ignores the rest',
  { handler: shadowHandle, from: '.shadow-text' },
  false,
);
// The Vue component accepts a boolean here; it has never limited swiping.
check('true: drags from anywhere', { handler: true, from: '.text' }, true);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
