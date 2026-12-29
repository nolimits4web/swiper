// https://github.com/nolimits4web/swiper/issues/7994: with slidesPerView: 'auto', autoHeight only
// measured the active slide, so other slides that fit in the view were cut off when they are higher.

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
    // Some Node globals are read-only.
  }
}
globalThis.window = win;

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

// Slides are given as [width, height], the slider is 400px wide
function mount(t, sizes, { dir = 'ltr', ...params } = {}) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.dir = dir;
  el.innerHTML = '<div class="swiper-wrapper"></div>';
  document.body.append(el);

  // happy-dom does not lay out the slides. Supply their untransformed positions.
  let offset = 0;
  for (const [width, height] of sizes) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.style.cssText = `width: ${width}px; box-sizing: border-box`;
    Object.defineProperties(slide, {
      offsetLeft: { value: dir === 'rtl' ? 400 - offset - width : offset },
      offsetWidth: { value: width },
      offsetHeight: { value: height },
    });
    el.firstElementChild.append(slide);
    offset += width;
  }

  const swiper = new Swiper(el, {
    width: 400,
    speed: 0,
    resizeObserver: false,
    slidesPerView: 'auto',
    autoHeight: true,
    ...params,
  });
  t.after(() => {
    swiper.destroy();
    el.remove();
  });
  return swiper;
}

for (const dir of ['ltr', 'rtl']) {
  test(`the last slide fits next to the active one (${dir})`, (t) => {
    const swiper = mount(
      t,
      [
        [320, 100],
        [280, 80],
        [120, 160],
      ],
      { dir },
    );
    assert.equal(swiper.wrapperEl.style.height, '100px');
    swiper.slideTo(2);
    assert.equal(swiper.activeIndex, 1);
    assert.equal(swiper.wrapperEl.style.height, '160px');
    swiper.slideTo(0);
    assert.equal(swiper.wrapperEl.style.height, '100px');
  });
}

test('all the slides that fit in the view are measured', (t) => {
  const swiper = mount(t, [
    [130, 50],
    [130, 200],
    [130, 80],
    [130, 300],
  ]);
  assert.equal(swiper.wrapperEl.style.height, '200px');
  swiper.slideTo(1);
  assert.equal(swiper.wrapperEl.style.height, '300px');
});

for (const centeredSlides of [false, true]) {
  test(`a neighbor peeking in is not measured (centeredSlides: ${centeredSlides})`, (t) => {
    const heights = [100, 300, 100, 200];
    const swiper = mount(
      t,
      heights.map((height) => [320, height]),
      { centeredSlides },
    );
    heights.slice(0, 3).forEach((height, index) => {
      swiper.slideTo(index);
      assert.equal(swiper.wrapperEl.style.height, `${height}px`);
    });
  });
}

test('an active slide that is wider than the view is measured', (t) => {
  const swiper = mount(t, [
    [500, 150],
    [300, 80],
  ]);
  assert.equal(swiper.wrapperEl.style.height, '150px');
});
