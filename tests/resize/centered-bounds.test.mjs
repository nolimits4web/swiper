import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const force = new Set(['Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'ShadowRoot']);
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window' && !force.has(key)) continue;
  try {
    globalThis[key] = win[key];
  } catch {
    /* read-only global */
  }
}
globalThis.window = win;

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

test('resizing at the beginning keeps the first bounded centered slide in view', () => {
  const el = document.createElement('div');
  el.innerHTML =
    '<div class="swiper-wrapper">' +
    '<div class="swiper-slide" style="width: 210px; box-sizing: border-box"></div>'.repeat(4) +
    '</div>';
  document.body.append(el);
  let width = 550;
  Object.defineProperty(el, 'clientWidth', { get: () => width });
  Object.defineProperty(el, 'offsetWidth', { get: () => width });

  const swiper = new Swiper(el, {
    centeredSlides: true,
    centeredSlidesBounds: true,
    slidesPerView: 'auto',
    resizeObserver: false,
  });
  try {
    assert.equal(swiper.isBeginning, true);
    width = 540;
    swiper.emit('resize');
    assert.equal(swiper.isBeginning, true);
    assert.equal(Math.abs(swiper.getTranslate()), 0);
    swiper.slideTo(2, 0);
    assert.equal(swiper.isBeginning, false);
    width = 530;
    swiper.emit('resize');
    assert.equal(swiper.activeIndex, 2);
  } finally {
    swiper.destroy();
    el.remove();
  }
});
