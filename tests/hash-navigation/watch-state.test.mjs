// Regression test for hashNavigation.watchState on slides without data-hash.
//
// Sliding to one clears the hash (or sets it from data-history), and the hashchange that follows
// looked like a navigation to an unknown hash, which sent the slider back to the first slide.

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

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

let swiper;

function createSwiper(params = { watchState: true }) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">
    <div class="swiper-slide" data-hash="first"></div>
    <div class="swiper-slide" data-hash="second"></div>
    <div class="swiper-slide"></div>
    <div class="swiper-slide" data-history="fourth"></div>
  </div>`;
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  swiper = new Swiper(el, { speed: 0, resizeObserver: false, hashNavigation: params });
}

const hashChange = () => new Promise((resolve) => win.setTimeout(resolve, 10));

afterEach(async () => {
  swiper.destroy();
  document.body.replaceChildren();
  win.location.hash = '';
  await hashChange();
});

test('stays on a slide without a hash', async () => {
  createSwiper();
  swiper.slideTo(1);
  await hashChange();
  swiper.slideTo(2);
  await hashChange();
  assert.equal(win.location.hash, '');
  assert.equal(swiper.activeIndex, 2);
});

test('stays on a slide that has its hash in data-history', async () => {
  createSwiper();
  swiper.slideTo(3);
  await hashChange();
  assert.equal(win.location.hash, '#fourth');
  assert.equal(swiper.activeIndex, 3);
});

test('leaves a slide without a hash when the hash changes', async () => {
  createSwiper();
  swiper.slideTo(1);
  await hashChange();
  swiper.slideTo(2);
  await hashChange();
  win.location.hash = 'second';
  await hashChange();
  assert.equal(swiper.activeIndex, 1);
});

test('goes to the first slide when the hash is cleared on a slide that has one', async () => {
  createSwiper();
  swiper.slideTo(1);
  await hashChange();
  win.location.hash = '';
  await hashChange();
  assert.equal(swiper.activeIndex, 0);
});

test('opens the slide of a deep link to a hash from data-history', () => {
  win.location.hash = 'fourth';
  createSwiper(true);
  assert.equal(swiper.activeIndex, 3);
});
