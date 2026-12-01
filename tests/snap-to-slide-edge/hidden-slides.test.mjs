// Regression for #8240: update() on a Grid swiper initialized in a hidden (never measured)
// container threw from updateActiveIndex(). happy-dom has no layout, so clientWidth is 0 until
// we define it, which models the container becoming visible.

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

test('snapToSlideEdge ignores hidden slides when limiting the last snap', () => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(8)}${'<div class="swiper-slide" style="display: none"></div>'.repeat(2)}</div>`;
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 250 });
  document.body.append(el);

  const swiper = new Swiper(el, {
    slidesPerView: 2.5,
    snapToSlideEdge: true,
    resizeObserver: false,
  });
  assert.deepEqual(
    swiper.snapGrid.map((snap) => snap + 0),
    [0, 100, 200, 300, 400, 500, 600],
  );

  swiper.destroy();
  el.remove();
});
