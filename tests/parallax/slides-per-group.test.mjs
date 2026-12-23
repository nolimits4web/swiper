// With slidesPerGroup, parallax elements of the active group must be at rest (progress 0) and the
// other groups fully displaced, whatever the group size.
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

// happy-dom has no layout: place slides one after another like the browser does
Object.defineProperty(win.HTMLElement.prototype, 'offsetLeft', {
  configurable: true,
  get() {
    return Number(this.column ?? this.dataset.n ?? 0) * (this.swiperSlideSize ?? 0);
  },
});

const slideHtml = (i) =>
  `<div class="swiper-slide" data-n="${i}"><p data-swiper-parallax-x="-100"></p></div>`;

// Parallax progress of every slide on each page, e.g. `0 0 -1 -1`
const getPages = (count, params) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  const slides = Array.from({ length: count }, (_, i) => slideHtml(i)).join('');
  el.innerHTML = `<div class="swiper-wrapper">${params.virtual ? '' : slides}</div>`;
  document.body.append(el);
  const swiper = new Swiper(el, {
    width: 600,
    height: 100,
    speed: 0,
    parallax: true,
    resizeObserver: false,
    ...params,
  });
  const pages = swiper.snapGrid.map((_, page) => {
    if (page > 0) swiper.slideNext(0);
    const progress = Array(count).fill('.');
    swiper.slides.forEach((slideEl) => {
      const [, x] = slideEl.firstElementChild.style.transform.match(/translate3d\((.+?)px/);
      progress[slideEl.dataset.n] = Math.round(x) / -100 + 0;
    });
    return progress.join(' ');
  });
  swiper.destroy();
  el.remove();
  return pages;
};

test('groups of 2', () => {
  assert.deepEqual(getPages(6, { slidesPerView: 2, slidesPerGroup: 2 }), [
    '0 0 -1 -1 -1 -1',
    '1 1 0 0 -1 -1',
    '1 1 1 1 0 0',
  ]);
});

test('groups of 3', () => {
  assert.deepEqual(getPages(9, { slidesPerView: 3, slidesPerGroup: 3 }), [
    '0 0 0 -1 -1 -1 -1 -1 -1',
    '1 1 1 0 0 0 -1 -1 -1',
    '1 1 1 1 1 1 0 0 0',
  ]);
});

test('last group is not full: its page also shows slides of the previous group', () => {
  assert.deepEqual(getPages(7, { slidesPerView: 3, slidesPerGroup: 3 }), [
    '0 0 0 -1 -1 -1 -1',
    '1 1 1 0 0 0 -1',
    '1 1 1 1 0 0 0',
  ]);
});

test('slides after the last snap are at rest on its page', () => {
  assert.deepEqual(getPages(10, { slidesPerView: 4, slidesPerGroup: 3 }), [
    '0 0 0 -1 -1 -1 -1 -1 -1 -1',
    '1 1 1 0 0 0 -1 -1 -1 -1',
    '1 1 1 1 1 1 0 0 0 0',
  ]);
});

test('slidesPerGroupSkip', () => {
  const params = { slidesPerView: 2, slidesPerGroup: 2, slidesPerGroupSkip: 1 };
  assert.deepEqual(getPages(5, params), ['0 -1 -1 -1 -1', '1 0 0 -1 -1', '1 1 1 0 0']);
});

test('grid', () => {
  const params = { slidesPerView: 2, slidesPerGroup: 2, grid: { rows: 2 } };
  assert.deepEqual(getPages(8, params), ['0 0 0 0 -1 -1 -1 -1', '1 1 1 1 0 0 0 0']);
});

test('virtual slides', () => {
  const virtual = {
    slides: Array.from({ length: 9 }, (_, i) => i),
    renderSlide: (_, i) => slideHtml(i).replace('data-n', `data-swiper-slide-index="${i}" data-n`),
  };
  assert.deepEqual(getPages(9, { slidesPerView: 3, slidesPerGroup: 3, virtual }), [
    '0 0 0 -1 -1 -1 . . .',
    '1 1 1 0 0 0 -1 -1 -1',
    '. . . 1 1 1 0 0 0',
  ]);
});
