// #7641: with a11y.paginationSingleTabStop, clickable pagination bullets are one tab stop (only the
// active bullet has tabindex 0) and the arrow keys, Home and End move between them, as in the
// WAI-ARIA tabbed carousel pattern. Without the option every bullet stays a tab stop.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set([
  'Event',
  'CustomEvent',
  'KeyboardEvent',
  'Node',
  'Element',
  'HTMLElement',
  'ShadowRoot',
]);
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

const create = (a11y, extra = {}) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(4)}</div><div class="swiper-pagination"></div>`;
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 400 });
  const swiper = new Swiper(el, {
    speed: 0,
    resizeObserver: false,
    pagination: { el: '.swiper-pagination', clickable: true },
    a11y,
    ...extra,
  });
  const bullets = () => [...el.querySelectorAll('.swiper-pagination-bullet')];
  const tabIndexes = () => bullets().map((b) => b.getAttribute('tabindex'));
  const press = (bullet, key, init = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    bullet.dispatchEvent(event);
    return event;
  };
  return { el, swiper, bullets, tabIndexes, press };
};

test('every bullet is a tab stop by default', () => {
  const { el, swiper, tabIndexes } = create({});
  assert.deepEqual(tabIndexes(), ['0', '0', '0', '0']);
  swiper.destroy();
  el.remove();
});

test('only the active bullet is a tab stop with paginationSingleTabStop', () => {
  const { el, swiper, tabIndexes } = create({ paginationSingleTabStop: true });
  assert.deepEqual(tabIndexes(), ['0', '-1', '-1', '-1']);
  swiper.slideTo(2);
  assert.deepEqual(tabIndexes(), ['-1', '-1', '0', '-1']);
  swiper.destroy();
  el.remove();
});

test('arrow keys, Home and End move focus and go to the slide', () => {
  const { el, swiper, bullets, tabIndexes, press } = create({ paginationSingleTabStop: true });

  const right = press(bullets()[0], 'ArrowRight');
  assert.equal(right.defaultPrevented, true);
  assert.equal(swiper.activeIndex, 1);
  assert.equal(document.activeElement, bullets()[1]);
  assert.deepEqual(tabIndexes(), ['-1', '0', '-1', '-1']);

  press(bullets()[1], 'End');
  assert.equal(swiper.activeIndex, 3);
  assert.equal(document.activeElement, bullets()[3]);

  press(bullets()[3], 'ArrowRight'); // wraps to the first bullet
  assert.equal(swiper.activeIndex, 0);

  press(bullets()[0], 'ArrowLeft'); // wraps to the last bullet
  assert.equal(swiper.activeIndex, 3);

  press(bullets()[3], 'Home');
  assert.equal(swiper.activeIndex, 0);
  assert.equal(document.activeElement, bullets()[0]);

  const other = press(bullets()[0], 'a');
  assert.equal(other.defaultPrevented, false);
  assert.equal(swiper.activeIndex, 0);

  swiper.destroy();
  el.remove();
});

test('arrow keys do nothing without the option', () => {
  const { el, swiper, bullets, press } = create({});
  const event = press(bullets()[0], 'ArrowRight');
  assert.equal(event.defaultPrevented, false);
  assert.equal(swiper.activeIndex, 0);
  swiper.destroy();
  el.remove();
});

test('left and right are swapped in RTL', () => {
  const { el, swiper, bullets, press } = create({ paginationSingleTabStop: true });
  swiper.changeLanguageDirection('rtl');
  press(bullets()[0], 'ArrowLeft');
  assert.equal(swiper.activeIndex, 1);
  press(bullets()[1], 'ArrowRight');
  assert.equal(swiper.activeIndex, 0);
  swiper.destroy();
  el.remove();
});

test('arrow keys move by one slide with the Keyboard module enabled', () => {
  const { el, swiper, bullets, press } = create(
    { paginationSingleTabStop: true },
    { keyboard: { enabled: true, onlyInViewport: false } },
  );
  const arrowRight = (target) => press(target, 'ArrowRight', { keyCode: 39 });
  arrowRight(bullets()[0]);
  assert.equal(swiper.activeIndex, 1);
  assert.equal(document.activeElement, bullets()[1]);

  // The Keyboard module itself still works outside of the pagination
  arrowRight(document.body);
  assert.equal(swiper.activeIndex, 2);
  swiper.destroy();
  el.remove();
});

for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
  test(`arrow keys with ${modifier} are left to the browser`, () => {
    const { el, swiper, bullets, press } = create({ paginationSingleTabStop: true });
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
      const event = press(bullets()[0], key, { [modifier]: true });
      assert.equal(event.defaultPrevented, false);
      assert.equal(swiper.activeIndex, 0);
    }
    swiper.destroy();
    el.remove();
  });
}
