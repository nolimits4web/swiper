// Regression for #7217: a centered swiper initialized in a hidden container kept NaN slide offsets
// and progress after it was shown, until update() was called. happy-dom has no layout, so the
// sizes are defined here to model the container becoming visible.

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

for (const params of [{ centeredSlides: true }, { effect: 'cards' }]) {
  test(`hidden swiper gets slide offsets once shown: ${JSON.stringify(params)}`, () => {
    const el = document.createElement('div');
    el.className = 'swiper';
    el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(3)}</div>`;
    document.body.append(el);

    const swiper = new Swiper(el, { ...params, watchSlidesProgress: true, resizeObserver: false });
    assert.equal(swiper.size, undefined);

    for (const key of ['clientWidth', 'offsetWidth']) {
      Object.defineProperty(el, key, { configurable: true, get: () => 600 });
    }
    swiper.slides.forEach((slideEl, i) => {
      Object.defineProperty(slideEl, 'offsetLeft', { configurable: true, get: () => i * 600 });
    });
    window.dispatchEvent(new Event('resize'));

    assert.deepEqual(
      swiper.slides.map((slideEl) => slideEl.swiperSlideOffset),
      [0, 600, 1200],
    );
    assert.deepEqual(
      swiper.slides.map((slideEl) => slideEl.progress),
      [0, -1, -2],
    );

    swiper.destroy();
    el.remove();
  });
}
