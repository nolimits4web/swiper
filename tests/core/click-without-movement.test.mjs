// Regression test for clicks cancelled by a pointermove that doesn't move (#8039).
//
// Chrome can fire a pointermove at the pointerdown position, for example when the same click also
// focuses the browser window (https://issues.chromium.org/issues/41458793). onTouchMove() treated
// any pointermove on a focused button or input, or on any element while allowTouchMove is false,
// as a drag: it set allowClick to false, so onClick() called preventDefault() on the click (no form
// submit, no link navigation) and Swiper didn't emit its own `click` event.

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

function createSwiper(tagName, params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const wrapper = document.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (let i = 0; i < 3; i += 1) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    const control = document.createElement(tagName);
    if (tagName === 'a') control.href = `#slide-${i}`;
    control.textContent = `Slide ${i}`;
    slide.append(control);
    wrapper.append(slide);
  }
  el.append(wrapper);
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  swiper = new Swiper(el, { speed: 0, resizeObserver: false, ...params });
  return swiper;
}

// happy-dom leaves pageX/pageY at 0, so set them on the event.
function pointer(type, x, y = 50) {
  const event = new win.PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, 'pageX', { value: x });
  Object.defineProperty(event, 'pageY', { value: y });
  return event;
}

// Press on the control, move the pointer to moveX, release, and return the click that follows.
function clickWithMove(control, moveX) {
  const down = pointer('pointerdown', 50);
  control.dispatchEvent(down);
  // The browser focuses a button on mousedown unless Swiper prevented it.
  if (!down.defaultPrevented && control.tagName === 'BUTTON') control.focus();
  control.dispatchEvent(pointer('pointermove', moveX));
  control.dispatchEvent(pointer('pointerup', moveX));
  const click = new win.MouseEvent('click', { bubbles: true, cancelable: true });
  control.dispatchEvent(click);
  return click;
}

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
});

test('a pointermove without movement keeps the click on a focused button', () => {
  createSwiper('button');
  let clicks = 0;
  swiper.on('click', () => {
    clicks += 1;
  });
  const button = swiper.slides[0].querySelector('button');
  const click = clickWithMove(button, 50);
  assert.equal(document.activeElement, button);
  assert.equal(click.defaultPrevented, false);
  assert.equal(clicks, 1);
});

test('dragging on a focused button still cancels the click', () => {
  createSwiper('button');
  const click = clickWithMove(swiper.slides[0].querySelector('button'), 80);
  assert.equal(click.defaultPrevented, true);
});

test('a pointermove without movement keeps the click on a link when allowTouchMove is false', () => {
  createSwiper('a', { allowTouchMove: false });
  let clicks = 0;
  swiper.on('click', () => {
    clicks += 1;
  });
  const click = clickWithMove(swiper.slides[0].querySelector('a'), 50);
  assert.equal(click.defaultPrevented, false);
  assert.equal(clicks, 1);
});

test('dragging on a link still cancels the click when allowTouchMove is false', () => {
  createSwiper('a', { allowTouchMove: false });
  const click = clickWithMove(swiper.slides[0].querySelector('a'), 80);
  assert.equal(click.defaultPrevented, true);
});
