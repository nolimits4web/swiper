// Removing slides from a grid slider threw "Cannot read properties of undefined (reading
// 'getAttribute')" from updateActiveIndex() when the active column was gone. In React that
// unmounts the whole app.
//
// - In a loop, loopDestroy() restored the order of the slides, but not the columns they were tagged
//   with, and went to a column that no longer existed.
// - Without a loop it happened when all the slides were removed, e.g. while a list is reloading.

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
// The loop warns about an empty list of slides
console.warn = () => {};

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

let swiper;
let wrapper;

function createSwiper(slidesLength, params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = '<div class="swiper-wrapper"></div>';
  document.body.append(el);
  wrapper = el.firstElementChild;
  setSlides(slidesLength);
  swiper = new Swiper(el, {
    width: 300,
    height: 200,
    speed: 0,
    resizeObserver: false,
    slidesPerView: 2,
    grid: { rows: 2 },
    ...params,
  });
}

// Like a framework re-render: keeps the first slides and adds or removes the other ones
function setSlides(length) {
  const slides = [...wrapper.children].filter((el) => !el.matches('.swiper-slide-blank'));
  slides.sort((a, b) => a.textContent - b.textContent);
  slides.slice(length).forEach((el) => el.remove());
  for (let i = slides.length; i < length; i += 1) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.textContent = i;
    wrapper.append(slide);
  }
}

// What the React, Vue and Element updates do when the slides change
function reloop() {
  swiper.loopDestroy();
  swiper.loopCreate();
  swiper.update();
}

// The two slides of the active column
const activeColumn = () =>
  swiper.slides
    .filter((el) => el.column === swiper.activeIndex)
    .map((el) => Number(el.textContent));

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
});

for (const params of [{}, { centeredSlides: true, slidesPerView: 3 }]) {
  const name = params.centeredSlides ? 'centered loop' : 'loop';
  for (let column = 0; column < 7; column += 1) {
    test(`${name}: 14 -> 10 slides from column ${column}`, () => {
      createSwiper(14, { loop: true, ...params });
      for (let i = 0; i < column; i += 1) swiper.slideNext();
      assert.equal(swiper.realIndex, column);

      setSlides(10);
      reloop();
      const expected = Math.min(column, 4);
      assert.equal(swiper.realIndex, expected);
      assert.deepEqual(activeColumn(), [expected * 2, expected * 2 + 1]);

      // Navigation goes around all the columns
      for (let i = 1; i <= 5; i += 1) {
        swiper.slideNext();
        assert.equal(swiper.realIndex, (expected + i) % 5);
      }
    });
  }
}

test('loop: does not stay on blank slides', () => {
  createSwiper(12, { loop: true });
  for (let i = 0; i < 5; i += 1) swiper.slideNext();
  for (const length of [9, 7]) {
    setSlides(length);
    reloop();
    assert.equal(swiper.realIndex, Math.ceil(length / 2) - 1);
  }
});

for (const loop of [true, false]) {
  test(`${loop ? 'loop' : 'no loop'}: all the slides are removed and added again`, () => {
    createSwiper(12, { loop });
    swiper.slideNext();
    for (const length of [0, 12]) {
      setSlides(length);
      if (loop) reloop();
      else swiper.update();
    }
    assert.equal(swiper.slides.length, 12);
    swiper.slideToLoop(0);
    swiper.slideNext();
    assert.equal(swiper.realIndex, 1);
    assert.deepEqual(activeColumn(), [2, 3]);
  });
}
