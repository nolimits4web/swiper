// Regression for #8333: with slidesPerGroup > 1, parallax elements of every
// visible slide must be at rest after the slider stops, including when
// slidesPerView is larger than slidesPerGroup and when centeredSlides is on.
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

// happy-dom has no layout: place slides one after another like the browser does.
Object.defineProperty(win.HTMLElement.prototype, 'offsetLeft', {
  configurable: true,
  get() {
    return Number(this.dataset.n ?? 0) * (this.swiperSlideSize ?? 0);
  },
});
Object.defineProperty(win.HTMLElement.prototype, 'offsetWidth', {
  configurable: true,
  get() {
    if (this.classList?.contains('swiper')) return 600;
    if (this.classList?.contains('swiper-slide')) return this.swiperSlideSize ?? 0;
    return 0;
  },
});

const slideHtml = (index) =>
  `<div class="swiper-slide" data-n="${index}"><p data-swiper-parallax="-60"></p></div>`;

const parallaxX = (slideEl) => {
  const transform = slideEl.querySelector('p').style.transform;
  const match = transform && transform.match(/translate3d\(([-0-9.]+)px/);
  return match ? Number(match[1]) : NaN;
};

const createSwiper = (count, params) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${Array.from({ length: count }, (_, index) =>
    slideHtml(index),
  ).join('')}</div>`;
  document.body.append(el);
  const swiper = new Swiper(el, {
    width: 600,
    height: 200,
    speed: 0,
    parallax: true,
    resizeObserver: false,
    ...params,
  });
  return { el, swiper };
};

const visibleParallax = (swiper) =>
  swiper.slides
    .filter((slideEl) => slideEl.classList.contains(swiper.params.slideVisibleClass))
    .map((slideEl) => ({ index: Number(slideEl.dataset.n), x: parallaxX(slideEl) }));

test('groups of 3 keep every visible slide at rest', () => {
  const { el, swiper } = createSwiper(12, { slidesPerView: 3, slidesPerGroup: 3 });
  swiper.slideNext(0);
  assert.deepEqual(visibleParallax(swiper), [
    { index: 3, x: 0 },
    { index: 4, x: 0 },
    { index: 5, x: 0 },
  ]);
  swiper.destroy();
  el.remove();
});

test('slidesPerView larger than slidesPerGroup keeps the next group at rest', () => {
  const { el, swiper } = createSwiper(12, { slidesPerView: 4, slidesPerGroup: 2 });
  swiper.slideNext(0);
  assert.deepEqual(visibleParallax(swiper), [
    { index: 2, x: 0 },
    { index: 3, x: 0 },
    { index: 4, x: 0 },
    { index: 5, x: 0 },
  ]);
  swiper.destroy();
  el.remove();
});

test('centeredSlides keeps the previous group at rest when it is still visible', () => {
  const { el, swiper } = createSwiper(12, {
    slidesPerView: 3,
    slidesPerGroup: 3,
    centeredSlides: true,
  });
  swiper.slideNext(0);
  const visible = visibleParallax(swiper);
  assert.ok(visible.length >= 3);
  assert.deepEqual(
    visible.map((slide) => slide.x),
    visible.map(() => 0),
  );
  swiper.destroy();
  el.remove();
});

test('groups of 2 keep the previous resting behavior', () => {
  const { el, swiper } = createSwiper(12, { slidesPerView: 2, slidesPerGroup: 2 });
  swiper.slideNext(0);
  assert.equal(parallaxX(swiper.slides[0]), -60);
  assert.equal(parallaxX(swiper.slides[1]), -60);
  assert.equal(parallaxX(swiper.slides[2]), 0);
  assert.equal(parallaxX(swiper.slides[3]), 0);
  assert.equal(parallaxX(swiper.slides[4]), 60);
  swiper.destroy();
  el.remove();
});

test('slidesPerGroup 1 still uses each slide progress', () => {
  const { el, swiper } = createSwiper(12, { slidesPerView: 3, slidesPerGroup: 1 });
  assert.equal(parallaxX(swiper.slides[0]), 0);
  assert.equal(parallaxX(swiper.slides[1]), 60);
  assert.equal(parallaxX(swiper.slides[2]), 60);
  swiper.destroy();
  el.remove();
});
