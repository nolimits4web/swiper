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

function createSwiper(width, params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const slide = '<div class="swiper-slide" style="width: 200px; box-sizing: border-box"></div>';
  el.innerHTML = `<div class="swiper-wrapper">${slide.repeat(6)}</div>`;
  document.body.append(el);
  Object.defineProperty(el, 'offsetWidth', { get: () => width });

  return new Swiper(el, {
    width,
    slidesPerView: 'auto',
    centeredSlides: true,
    centeredSlidesBounds: true,
    resizeObserver: false,
    speed: 0,
    ...params,
  });
}

for (const action of ['resize', 'update']) {
  const refresh = (swiper) => (action === 'resize' ? swiper.emit('resize') : swiper.update());

  test(`#8091: ${action} keeps bounded centered slides at the start`, () => {
    const swiper = createSwiper(500);
    // The second slide is nearest the center even though the first slide is fully visible.
    assert.equal(swiper.activeIndex, 1);
    assert.equal(swiper.translate, 0);
    refresh(swiper);
    assert.equal(swiper.translate, 0);
    swiper.params.width = 400;
    refresh(swiper);
    assert.equal(swiper.translate, 0);

    swiper.slideTo(2);
    swiper.params.width = 500;
    refresh(swiper);
    assert.equal(swiper.translate, -250);
    assert.equal(swiper.activeIndex, 2);

    swiper.el.remove();
    swiper.destroy();
  });

  test(`#8091: ${action} respects an explicit index when normalization is disabled`, () => {
    const swiper = createSwiper(700, { initialSlide: 1, normalizeSlideIndex: false });
    assert.equal(swiper.activeIndex, 1);
    assert.equal(swiper.translate, 0);
    swiper.params.width = 500;
    refresh(swiper);
    assert.equal(swiper.activeIndex, 1);
    assert.equal(swiper.translate, -50);

    swiper.el.remove();
    swiper.destroy();
  });
}
