// Regression for #7812: class names with & % ; or a backtick (Tailwind arbitrary values like
// "[&>*]:h-2" or "w-[50%]") were not escaped in the selector built from pagination classes, so
// querySelectorAll threw while rendering the bullets. Class names that start with a digit (Tailwind
// "2xl:w-4") threw too.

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

for (const bulletClass of ['[&>*]:h-2', 'a&b', 'w-[50%]', 'a;b', 'a`b', '2xl:w-4']) {
  test(`pagination works with bulletClass "${bulletClass}"`, () => {
    const el = document.createElement('div');
    el.className = 'swiper';
    el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(3)}</div><div class="pagination"></div>`;
    document.body.append(el);
    Object.defineProperty(el, 'clientWidth', {
      configurable: true,
      get: () => 300,
    });

    const swiper = new Swiper(el, {
      resizeObserver: false,
      pagination: {
        el: el.querySelector('.pagination'),
        clickable: true,
        bulletClass,
      },
    });
    assert.equal(el.querySelectorAll('.pagination > span').length, 3);
    assert.equal(swiper.pagination.bullets.length, 3);
    assert.doesNotThrow(() => swiper.slideNext(0));

    swiper.destroy();
    el.remove();
  });
}
