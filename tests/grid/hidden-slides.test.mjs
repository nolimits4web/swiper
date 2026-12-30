// Regression for #8065: slides hidden with `display: none` still took a place in the Grid
// layout. They counted toward the wrapper size, so the slider kept snap points over empty space,
// and they shifted the row of every visible slide after them.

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

const createSwiper = (fill, hidden) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(8)}</div>`;
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 600 });
  const slides = [...el.querySelectorAll('.swiper-slide')];
  hidden.forEach((index) => {
    slides[index].style.display = 'none';
  });
  const swiper = new Swiper(el, {
    slidesPerView: 2,
    spaceBetween: 10,
    grid: { rows: 2, fill },
    resizeObserver: false,
  });
  const visible = slides.filter((slide) => slide.style.display !== 'none');
  return { el, swiper, slides, visible };
};

for (const fill of ['column', 'row']) {
  test(`hidden slides do not add pages to a ${fill} grid`, () => {
    const all = createSwiper(fill, []);
    assert.equal(all.swiper.snapGrid.length, 3);
    all.swiper.destroy();
    all.el.remove();

    // 4 of the 8 slides stay visible: one page of 2 x 2.
    const { el, swiper } = createSwiper(fill, [1, 2, 5, 6]);
    assert.equal(swiper.snapGrid.length, 1);
    assert.equal(swiper.virtualSize, 600);
    swiper.slideNext(0);
    assert.equal(swiper.translate, 0);

    swiper.destroy();
    el.remove();
  });

  test(`hidden slides do not shift the rows of a ${fill} grid`, () => {
    const { el, swiper, visible } = createSwiper(fill, [1]);
    const rows = fill === 'column' ? [0, 1, 0, 1, 0, 1, 0] : [0, 0, 0, 0, 1, 1, 1];
    assert.deepEqual(
      visible.map((slide) => slide.row),
      rows,
    );
    assert.deepEqual(
      visible.map((slide) => slide.style.marginTop),
      rows.map((row) => (row ? '10px' : '')),
    );

    swiper.destroy();
    el.remove();
  });
}

test('showing hidden slides again restores the full grid', () => {
  const { el, swiper, slides } = createSwiper('column', [1, 2, 5, 6]);
  assert.equal(swiper.snapGrid.length, 1);

  slides.forEach((slide) => {
    slide.style.display = '';
  });
  swiper.update();
  assert.equal(swiper.virtualSize, 1210);
  assert.deepEqual(
    slides.map((slide) => slide.row),
    [0, 1, 0, 1, 0, 1, 0, 1],
  );

  swiper.destroy();
  el.remove();
});
