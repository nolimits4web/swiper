import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Window } from 'happy-dom';
const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set(['Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'ShadowRoot']);
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window' && !FORCE.has(key)) continue;
  try {
    globalThis[key] = win[key];
  } catch {}
}
globalThis.window = win;
const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');
function createSwiper(pagination) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(3)}</div><div class="pagination"></div>`;
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
  const swiper = new Swiper(el, {
    resizeObserver: false,
    pagination: { el: el.querySelector('.pagination'), clickable: true, ...pagination },
  });
  return { el, swiper };
} // createSwiper
test('renderBullet receives the swiper instance', () => {
  const calls = [];
  const { el, swiper } = createSwiper({
    renderBullet(index, className, swiperInstance) {
      calls.push({ index, className, swiperInstance });
      return `<span class="${className}">${index + 1}</span>`;
    },
  });
  assert.equal(calls.length, 3);
  calls.forEach((call, index) => {
    assert.equal(call.index, index);
    assert.equal(call.className, 'swiper-pagination-bullet');
    assert.ok(call.swiperInstance === swiper, 'renderBullet should receive the swiper instance');
  });
  assert.equal(el.querySelectorAll('.pagination > span').length, 3);
  swiper.destroy();
  el.remove();
});
test('renderBullet still works with only index and className', () => {
  const { el, swiper } = createSwiper({
    renderBullet(index, className) {
      return `<span class="${className}">${index + 1}</span>`;
    },
  });
  assert.deepEqual(
    [...el.querySelectorAll('.pagination > span')].map((b) => b.textContent),
    ['1', '2', '3'],
  );
  swiper.destroy();
  el.remove();
});
