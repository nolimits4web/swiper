// Regression for #8334: in RTL allowSlideNext and allowSlidePrev didn't stop slideNext(),
// slidePrev(), slideTo() and the navigation, and the keyboard checked the opposite lock.
// Going back with `allowSlideNext: false` in RTL has to keep working too (#6737).
// happy-dom has no layout, so clientWidth is defined here.

import assert from 'node:assert/strict';
import { test } from 'node:test';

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

const START = 3;
const ARROW_LEFT = 37;
const ARROW_RIGHT = 39;

const press = (keyCode) => {
  const event = new win.KeyboardEvent('keydown', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'keyCode', { value: keyCode });
  document.dispatchEvent(event);
};

// Slides moved by each way of navigation, starting from the same slide every time
const getMoves = (rtl, params) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  if (rtl) {
    el.dir = 'rtl';
    el.style.direction = 'rtl';
  }
  el.innerHTML = `
    <div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(7)}</div>
    <div class="swiper-button-prev"></div><div class="swiper-button-next"></div>`;
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 600 });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  document.body.append(el);
  const nextEl = el.querySelector('.swiper-button-next');
  const prevEl = el.querySelector('.swiper-button-prev');
  const swiper = new Swiper(el, {
    speed: 0,
    resizeObserver: false,
    initialSlide: START,
    navigation: { nextEl, prevEl },
    keyboard: { enabled: true, onlyInViewport: false },
    ...params,
  });
  assert.equal(swiper.rtlTranslate, rtl);

  const { allowSlideNext, allowSlidePrev } = swiper;
  const move = (navigate) => {
    Object.assign(swiper, { allowSlideNext: true, allowSlidePrev: true });
    swiper.slideTo(START, 0);
    Object.assign(swiper, { allowSlideNext, allowSlidePrev });
    navigate();
    return swiper.activeIndex - START;
  };
  const moves = {
    next: [
      move(() => swiper.slideNext()),
      move(() => swiper.slideTo(START + 1)),
      move(() => nextEl.click()),
      move(() => press(rtl ? ARROW_LEFT : ARROW_RIGHT)),
    ],
    prev: [
      move(() => swiper.slidePrev()),
      move(() => swiper.slideTo(START - 1)),
      move(() => prevEl.click()),
      move(() => press(rtl ? ARROW_RIGHT : ARROW_LEFT)),
    ],
  };
  swiper.destroy();
  el.remove();
  return moves;
};

for (const rtl of [false, true]) {
  const dir = rtl ? 'RTL' : 'LTR';
  const next = [1, 1, 1, 1];
  const prev = [-1, -1, -1, -1];
  const blocked = [0, 0, 0, 0];

  test(`${dir}: slides both ways without locks`, () => {
    assert.deepEqual(getMoves(rtl), { next, prev });
  });

  test(`${dir}: allowSlideNext: false blocks only the next slides`, () => {
    assert.deepEqual(getMoves(rtl, { allowSlideNext: false }), { next: blocked, prev });
  });

  test(`${dir}: allowSlidePrev: false blocks only the previous slides`, () => {
    assert.deepEqual(getMoves(rtl, { allowSlidePrev: false }), { next, prev: blocked });
  });
}
