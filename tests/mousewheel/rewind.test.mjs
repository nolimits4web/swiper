// Regression for #6167: with `rewind`, the mousewheel stopped at the first/last slide, while the
// buttons, the keyboard, swipes and autoplay go on at the other end. happy-dom has no layout, so
// clientWidth is defined by hand.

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

const createSwiper = (params) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(3)}</div>`;
  Object.defineProperty(el, 'clientWidth', { get: () => 600 });
  document.body.append(el);
  return new Swiper(el, { speed: 0, resizeObserver: false, mousewheel: true, ...params });
};

const wheel = (swiper, deltaY) => {
  const event = new win.WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true });
  swiper.slides[swiper.activeIndex].dispatchEvent(event);
  return event;
};

test('mousewheel goes on at the other end with rewind', () => {
  const swiper = createSwiper({ rewind: true, initialSlide: 2 });
  wheel(swiper, 5);
  assert.equal(swiper.activeIndex, 0);
  wheel(swiper, -5);
  assert.equal(swiper.activeIndex, 2);
  swiper.destroy();
});

test('mousewheel stays at the end without rewind', () => {
  const swiper = createSwiper({ initialSlide: 2 });
  wheel(swiper, 5);
  assert.equal(swiper.activeIndex, 2);
  swiper.destroy();
});

test('mousewheel releases the scroll at the end with rewind and releaseOnEdges', () => {
  const swiper = createSwiper({
    rewind: true,
    initialSlide: 2,
    mousewheel: { releaseOnEdges: true },
  });
  const event = wheel(swiper, 5);
  assert.equal(swiper.activeIndex, 2);
  assert.equal(event.defaultPrevented, false);
  swiper.destroy();
});

test('a nested slider with rewind keeps the wheel from the outer slider', () => {
  const outer = createSwiper({});
  const inner = createSwiper({ rewind: true, nested: true, initialSlide: 2 });
  outer.slides[0].append(inner.el);
  wheel(inner, 5);
  assert.equal(inner.activeIndex, 0);
  assert.equal(outer.activeIndex, 0);
  inner.destroy();
  outer.destroy();
});

test('a nested slider with rewind and nothing to scroll leaves the wheel to the outer slider', () => {
  const outer = createSwiper({});
  const inner = createSwiper({ rewind: true, nested: true, slidesPerView: 3 });
  outer.slides[0].append(inner.el);
  wheel(inner, 5);
  assert.equal(inner.activeIndex, 0);
  assert.equal(outer.activeIndex, 1);
  inner.destroy();
  outer.destroy();
});
