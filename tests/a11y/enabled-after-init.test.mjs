// Regression for #8332: the a11y module set up the pagination and the navigation only on init, so
// when a breakpoint or enable() turned them on later, bullets and arrows ignored Enter and Space,
// and the arrows had no role, label or tabindex.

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

const ENTER = 13;
const SPACE = 32;

const press = (el, keyCode) => {
  const event = new win.KeyboardEvent('keydown', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'keyCode', { value: keyCode });
  el.dispatchEvent(event);
};

const create = (params = {}) => {
  let width = 500;
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `
    <div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(5)}</div>
    <div class="swiper-pagination"></div>
    <div class="swiper-button-prev"></div><div class="swiper-button-next"></div>`;
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
  document.body.append(el);
  const nextEl = el.querySelector('.swiper-button-next');
  const prevEl = el.querySelector('.swiper-button-prev');
  const swiper = new Swiper(el, {
    speed: 0,
    resizeObserver: false,
    breakpointsBase: 'container',
    pagination: { el: el.querySelector('.swiper-pagination'), clickable: true, enabled: false },
    navigation: { nextEl, prevEl, enabled: false },
    ...params,
  });
  return {
    el,
    swiper,
    nextEl,
    prevEl,
    bullet: (index) => el.querySelectorAll('.swiper-pagination-bullet')[index],
    resize(value) {
      width = value;
      swiper.setBreakpoint();
      swiper.update();
    },
  };
};

const checkKeyboard = ({ swiper, bullet, nextEl, prevEl }) => {
  for (const key of [ENTER, SPACE]) {
    swiper.slideTo(0);
    press(bullet(2), key);
    assert.equal(swiper.activeIndex, 2, 'bullet');
    press(nextEl, key);
    assert.equal(swiper.activeIndex, 3, 'next');
    press(prevEl, key);
    assert.equal(swiper.activeIndex, 2, 'prev');
  }
};

const enable = ({ swiper }) => {
  swiper.pagination.enable();
  swiper.navigation.enable();
};
const disable = ({ swiper }) => {
  swiper.pagination.disable();
  swiper.navigation.disable();
};

test('a breakpoint enables the pagination and the navigation', () => {
  const on = { enabled: true };
  const slider = create({ breakpoints: { 600: { pagination: on, navigation: on } } });
  slider.resize(800);
  checkKeyboard(slider);
  slider.swiper.destroy();
  slider.el.remove();
});

test('enable() turns them on, also after disable()', () => {
  const slider = create();
  enable(slider);
  checkKeyboard(slider);
  disable(slider);
  enable(slider);
  checkKeyboard(slider);
  slider.swiper.destroy();
  slider.el.remove();
});

test('arrows enabled later get the same attributes as on init', () => {
  const attributes = ({ nextEl, prevEl }) =>
    [nextEl, prevEl].map((el) =>
      ['role', 'aria-label', 'tabindex', 'aria-disabled'].map((name) => el.getAttribute(name)),
    );
  const slider = create();
  enable(slider);
  assert.deepEqual(attributes(slider), [
    ['button', 'Next slide', '0', null],
    ['button', 'Previous slide', '-1', 'true'],
  ]);
  slider.swiper.destroy();
  slider.el.remove();
});

test('destroy() removes the listeners added later', () => {
  const slider = create();
  enable(slider);
  const { swiper, bullet, nextEl, prevEl } = slider;
  const bulletEl = bullet(2);
  let clicks = 0;
  bulletEl.addEventListener('click', () => {
    clicks += 1;
  });
  let slides = 0;
  swiper.slideNext = () => {
    slides += 1;
  };
  swiper.slidePrev = swiper.slideNext;
  swiper.destroy(false);
  [bulletEl, nextEl, prevEl].forEach((el) => press(el, ENTER));
  assert.deepEqual({ clicks, slides }, { clicks: 0, slides: 0 });
  slider.el.remove();
});

test('arrows are left alone when a11y is off', () => {
  const slider = create({ a11y: { enabled: false } });
  enable(slider);
  assert.equal(slider.nextEl.getAttribute('role'), null);
  press(slider.nextEl, ENTER);
  assert.equal(slider.swiper.activeIndex, 0);
  slider.swiper.destroy();
  slider.el.remove();
});
