// Regression for https://github.com/nolimits4web/swiper/issues/7591.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window') continue;
  try {
    globalThis[key] = win[key];
  } catch {
    /* read-only global */
  }
}
globalThis.window = win;
const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

for (const direction of ['horizontal', 'vertical']) {
  test(`dynamic ${direction} pagination keeps its size when active bullets are larger`, () => {
    const el = document.createElement('div');
    el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(8)}</div><div class="swiper-pagination"></div>`;
    document.body.append(el);
    const swiper = new Swiper(el, {
      direction,
      width: 300,
      height: 200,
      speed: 0,
      resizeObserver: false,
      pagination: {
        el: el.querySelector('.swiper-pagination'),
        dynamicBullets: true,
        renderBullet: (_, className) => `<span class="${className}" style="margin:4px"></span>`,
      },
      on: {
        paginationRender(instance) {
          for (const bullet of instance.pagination.bullets) {
            Object.defineProperty(
              bullet,
              direction === 'horizontal' ? 'offsetWidth' : 'offsetHeight',
              {
                configurable: true,
                get: () => (bullet.classList.contains('swiper-pagination-bullet-active') ? 40 : 8),
              },
            );
          }
        },
      },
    });
    const dimension = direction === 'horizontal' ? 'width' : 'height';
    assert.equal(swiper.pagination.el.style[dimension], '80px');
    for (const index of [1, 2, 7, 0]) {
      swiper.slideTo(index, 0);
      assert.equal(
        swiper.pagination.el.style[dimension],
        '80px',
        `size after moving to slide ${index}`,
      );
    }
    swiper.destroy(true, true);
    el.remove();
  });
}
