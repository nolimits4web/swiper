// Regression for #8295: with fractional slide widths, `offsetLeft` rounds the slide
// position to an integer, so a slide that is exactly flush with an edge computed a
// `slideBefore` just outside the fully-visible range and lost the class. happy-dom has
// no layout, so the measured values from the issue are set directly: container 335px,
// slides 150.75px wide with 24px gaps, exact positions 524.25 and 873.75 rounded by
// `offsetLeft` to 524 and 874.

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

test('fully-visible class survives sub-pixel offsetLeft rounding', () => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(6)}</div>`;
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 335 });

  const swiper = new Swiper(el, {
    slidesPerView: 'auto',
    spaceBetween: 24,
    watchSlidesProgress: true,
    resizeObserver: false,
  });

  swiper.size = 335;
  swiper.slidesSizesGrid = Array(6).fill(150.75);
  swiper.snapGrid = [0];
  const roundedOffsets = [0, 175, 349, 524, 699, 874];
  swiper.slides.forEach((slide, i) => {
    slide.swiperSlideOffset = roundedOffsets[i];
    slide.swiperSlideSize = 150.75;
  });

  // Slide 4 (index 3) is exactly flush with the left edge at translate -524.25, but its
  // rounded offset puts slideBefore at -0.25.
  swiper.updateSlidesProgress(-524.25);
  assert.equal(swiper.slides[3].classList.contains('swiper-slide-fully-visible'), true);
  // Slide 3 (index 2) ends before the left edge and must stay unmarked.
  assert.equal(swiper.slides[2].classList.contains('swiper-slide-fully-visible'), false);

  // Last slide is exactly flush with the right edge at translate -689.5, but its rounded
  // offset puts slideBefore at 184.5, past the 184.25 limit.
  swiper.updateSlidesProgress(-689.5);
  assert.equal(swiper.slides[5].classList.contains('swiper-slide-fully-visible'), true);
  assert.equal(swiper.slides[4].classList.contains('swiper-slide-fully-visible'), true);

  // A slide clipped by more than the rounding tolerance is still not fully visible:
  // at -530 the fourth slide starts 5.75px before the left edge.
  swiper.updateSlidesProgress(-530);
  assert.equal(swiper.slides[3].classList.contains('swiper-slide-fully-visible'), false);

  swiper.destroy();
  el.remove();
});
