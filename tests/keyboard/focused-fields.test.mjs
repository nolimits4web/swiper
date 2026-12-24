// Regression test for keyboard control while a form field has focus.
//
// The module leaves the keys to a focused input, textarea or contenteditable element, but it
// missed two cases and took the arrow keys away from the field:
//
// - a focused <select>, whose option could not be changed with the keyboard,
// - a field inside a shadow root, because document.activeElement is its host element.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set(['Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'ShadowRoot']);
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window' && !FORCE.has(key)) continue;
  try {
    globalThis[key] = win[key];
  } catch {
    /* read-only global */
  }
}
globalThis.window = win;

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

let swiper;

function createSwiper(params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const wrapper = document.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (let i = 0; i < 4; i += 1) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    wrapper.append(slide);
  }
  el.append(wrapper);
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  swiper = new Swiper(el, {
    speed: 0,
    resizeObserver: false,
    keyboard: { enabled: true },
    ...params,
  });
}

// Focuses the field and presses a key; returns whether Swiper took the key.
function press(field, keyCode) {
  field.focus();
  const event = new win.KeyboardEvent('keydown', { keyCode, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'keyCode', { value: keyCode });
  document.dispatchEvent(event);
  return event.defaultPrevented;
}

function addToShadowRoots(field, depth) {
  let parent = document.body;
  for (let i = 0; i < depth; i += 1) {
    const host = document.createElement('div');
    parent.append(host);
    parent = host.attachShadow({ mode: 'open' });
  }
  parent.append(field);
}

const ARROW_RIGHT = 39;
const ARROW_DOWN = 40;

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
});

for (const [direction, key] of [
  ['horizontal', ARROW_RIGHT],
  ['vertical', ARROW_DOWN],
]) {
  test(`${direction}: a focused select keeps its arrow keys`, () => {
    createSwiper({ direction });
    const select = document.createElement('select');
    document.body.append(select);

    assert.equal(press(select, key), false);
    assert.equal(swiper.activeIndex, 0);
  });
}

for (const tag of ['input', 'textarea', 'select']) {
  test(`a focused ${tag} in a shadow root keeps its arrow keys`, () => {
    createSwiper();
    const field = document.createElement(tag);
    addToShadowRoots(field, 2);

    assert.equal(press(field, ARROW_RIGHT), false);
    assert.equal(swiper.activeIndex, 0);
  });
}

test('a focused button, in a shadow root or not, leaves the arrow keys to the slider', () => {
  createSwiper();
  const button = document.createElement('button');
  document.body.append(button);
  assert.equal(press(button, ARROW_RIGHT), true);
  assert.equal(swiper.activeIndex, 1);

  const shadowButton = document.createElement('button');
  addToShadowRoots(shadowButton, 1);
  assert.equal(press(shadowButton, ARROW_RIGHT), true);
  assert.equal(swiper.activeIndex, 2);
});
