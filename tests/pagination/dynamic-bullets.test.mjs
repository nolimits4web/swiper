// https://github.com/nolimits4web/swiper/issues/7591: with dynamicBullets the size of the pagination
// comes from the size of one bullet. It was always the first one, so when the active bullet is wider,
// the pagination jumped on leaving the first slide.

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

// happy-dom has no layout: bullets are 4px with a 2px margin on each side, the active one is 16px.
// A bullet in `shrinking` is still on its way back from 16px to 4px.
function createSwiper(slidesLength) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(slidesLength)}</div><div class="swiper-pagination"></div>`;
  document.body.append(el);
  swiper = new Swiper(el, {
    width: 300,
    height: 200,
    speed: 0,
    resizeObserver: false,
    pagination: { el: '.swiper-pagination', dynamicBullets: true, dynamicMainBullets: 3 },
  });
  const { bullets } = swiper.pagination;
  const shrinking = new Set();
  for (const bullet of bullets) {
    bullet.style.margin = '0 2px';
    bullet.getAnimations = () => (shrinking.has(bullet) ? [{ transitionProperty: 'width' }] : []);
    Object.defineProperty(bullet, 'offsetWidth', {
      get() {
        if (bullet.classList.contains('swiper-pagination-bullet-active')) return 16;
        return shrinking.has(bullet) ? 12 : 4;
      },
    });
  }
  swiper.pagination.update();
  return { bullets, shrinking, width: () => swiper.pagination.el.style.width };
}

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
});

test('a wider active bullet does not change the size of the pagination', () => {
  const { bullets, width } = createSwiper(8);
  assert.equal(width(), '56px'); // 7 bullets of 8px
  for (const index of [1, 2, 7, 0, 1, 0]) {
    swiper.slideTo(index);
    assert.equal(width(), '56px', `slide ${index}`);
  }
  assert.equal(bullets[0].style.left, '16px');
});

test('a bullet that is still shrinking is not measured', () => {
  const { bullets, shrinking, width } = createSwiper(8);
  swiper.slideTo(1);
  shrinking.add(bullets[0]);
  swiper.slideTo(2);
  assert.equal(width(), '56px');
});

test('the size is kept when there is no bullet to measure', () => {
  const { bullets, shrinking, width } = createSwiper(2);
  swiper.slideTo(1);
  shrinking.add(bullets[0]);
  swiper.pagination.update();
  assert.equal(width(), '56px');
});
