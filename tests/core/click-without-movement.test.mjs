// Regression test for clicks cancelled by a pointer that didn't move or only trembled (#8039).
//
// Chrome can fire a pointermove at the pointerdown position, for example when the same click also
// focuses the browser window (https://issues.chromium.org/issues/41458793). onTouchMove() treated
// any pointermove on a focused button or input, or on any element while allowTouchMove is false,
// as a drag: it set allowClick to false, so onClick() called preventDefault() on the click (no form
// submit, no link navigation) and Swiper didn't emit its own `click` event.
//
// The press is still a click while the pointer moves less than `threshold`, limited to 1-5px.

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

// Press on the control, move the pointer by each of the offsets, release, and return whether the
// click that follows was kept.
function click(control, offsets) {
  let swiperClicks = 0;
  swiper.on('click', () => {
    swiperClicks += 1;
  });
  const down = pointer('pointerdown', 50);
  control.dispatchEvent(down);
  // The browser focuses a button on mousedown unless Swiper prevented it.
  if (!down.defaultPrevented && control.tagName === 'BUTTON') control.focus();
  offsets.forEach((offset) => control.dispatchEvent(pointer('pointermove', 50 + offset)));
  control.dispatchEvent(pointer('pointerup', 50 + offsets.at(-1)));
  const event = new win.MouseEvent('click', { bubbles: true, cancelable: true });
  control.dispatchEvent(event);
  assert.equal(swiperClicks, event.defaultPrevented ? 0 : 1, 'Swiper click event');
  return !event.defaultPrevented;
}

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
});

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

for (const [name, tagName, params] of [
  ['focused button', 'button', {}],
  ['link with allowTouchMove: false', 'a', { allowTouchMove: false }],
]) {
  for (const [move, offsets, threshold, isClick] of [
    ['no movement', [0], 5, true],
    ['1px', [1], 5, true],
    ['4px', [2, 4], 5, true],
    ['4px and back', [4, 0], 5, true],
    ['5px', [5], 5, false],
    ['30px', [10, 20, 30], 5, false],
    ['30px in steps of 1px', range(1, 30), 5, false],
    ['100px and back', [50, 100, 50, 0], 5, false],
    // The threshold is respected from 1px to 5px
    ['no movement', [0], 0, true],
    ['0.5px', [0.5], 0, true],
    ['1px', [1], 0, false],
    ['2px', [2], 3, true],
    ['3px', [3], 3, false],
    ['4px', [4], 100, true],
    ['50px', [25, 50], 100, false],
  ]) {
    test(`${name}, threshold ${threshold}: ${move} is ${isClick ? 'a click' : 'not a click'}`, () => {
      createSwiper(tagName, { ...params, threshold });
      const control = swiper.slides[0].querySelector(tagName);
      assert.equal(click(control, offsets), isClick);
      // The next press starts over
      assert.equal(click(control, [0]), true);
    });
  }
}
