// Slides that are buttons (e.g. thumbnails) must be draggable when they have focus.
//
// A click focuses the button. onTouchMove() then left a drag that started on it to the browser, as it
// does for a focused input, but marked it as moved without storing where the slider was. When the
// mouse got to the next slide, the drag went on from the position of the previous drag. With touch
// the target never changes, so the slider didn't move at all.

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

function createSwiper(tagName) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const slides = Array.from({ length: 12 }, () => `<${tagName} class="swiper-slide"></${tagName}>`);
  el.innerHTML = `<div class="swiper-wrapper">${slides.join('')}</div>`;
  document.body.append(el);
  swiper = new Swiper(el, {
    width: 400,
    height: 100,
    slidesPerView: 4,
    speed: 0,
    threshold: 0,
    resizeObserver: false,
  });
  // happy-dom doesn't compute transforms
  swiper.getTranslate = () => swiper.translate;
}

const pointer = (type, target, x) => {
  const event = new win.PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: x,
    clientY: 50,
  });
  Object.defineProperties(event, { pageX: { value: x }, pageY: { value: 50 } });
  target.dispatchEvent(event);
};

// Drags from the given slide, over the slides in `targets`; returns the translate after every move
function drag(slideIndex, fromX, moves) {
  const { slides } = swiper;
  slides[slideIndex].focus();
  pointer('pointerdown', slides[slideIndex], fromX);
  const positions = moves.map(([targetIndex, x]) => {
    pointer('pointermove', slides[targetIndex], x);
    return swiper.translate;
  });
  const [lastIndex, lastX] = moves.at(-1);
  pointer('pointerup', slides[lastIndex], lastX);
  return positions;
}

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
});

for (const tagName of ['div', 'button']) {
  test(`${tagName} slides: a drag starts from the current position`, () => {
    createSwiper(tagName);
    const forward = [
      [2, 230],
      [2, 210],
      [1, 150],
      [0, 50],
    ];
    assert.deepEqual(drag(2, 250, forward), [-20, -40, -100, -200]);

    // Make slide 2 the first one in view and drag it back, over the next ones
    swiper.slideTo(2, 0);
    assert.equal(swiper.translate, -200);
    const back = [
      [2, 70],
      [2, 90],
      [3, 150],
      [4, 250],
    ];
    assert.deepEqual(drag(2, 50, back), [-180, -160, -100, 0]);
  });
}

test('a drag that stays on the focused button moves the slider', () => {
  createSwiper('button');
  const moves = [
    [2, 230],
    [2, 150],
  ];
  assert.deepEqual(drag(2, 250, moves), [-20, -100]);
});
