// Regression for #8335: a breakpoint that doesn't set `grid` or `grabCursor` turned them off,
// although `swiper.params` kept the values. happy-dom has no layout, so clientWidth is defined here.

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

const create = (params) => {
  let width = 500;
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(8)}</div>`;
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
  document.body.append(el);
  const swiper = new Swiper(el, {
    slidesPerView: 2,
    breakpointsBase: 'container',
    resizeObserver: false,
    ...params,
  });
  return {
    resize(value) {
      width = value;
      swiper.setBreakpoint();
      swiper.update();
    },
    state: () => ({
      grid: el.classList.contains('swiper-grid'),
      column: el.classList.contains('swiper-grid-column'),
      cursor: swiper.wrapperEl.style.cursor,
    }),
    destroy() {
      swiper.destroy();
      el.remove();
    },
  };
};

const on = { grid: true, column: false, cursor: 'grab' };
const off = { grid: false, column: false, cursor: '' };
const grid = { rows: 2, fill: 'row' };

const check = (params, steps) => {
  const slider = create(params);
  steps.forEach(([width, expected]) => {
    slider.resize(width);
    assert.deepEqual(slider.state(), expected, `at ${width}px`);
  });
  slider.destroy();
};

test('a breakpoint keeps grid and grabCursor it does not set', () => {
  check({ grid, grabCursor: true, breakpoints: { 700: { spaceBetween: 20 } } }, [
    [500, on],
    [800, on],
    [500, on],
  ]);
});

test('a breakpoint keeps grid and grabCursor set by the previous breakpoint', () => {
  check({ breakpoints: { 700: { grid, grabCursor: true }, 900: { spaceBetween: 20 } } }, [
    [500, off],
    [800, on],
    [1000, on],
    [500, off],
  ]);
});

test('a breakpoint still turns grid and grabCursor off', () => {
  check(
    { grid, grabCursor: true, breakpoints: { 700: { grid: { rows: 1 }, grabCursor: false } } },
    [
      [500, on],
      [800, off],
      [500, on],
    ],
  );
});

test('a breakpoint can change only the grid fill', () => {
  check({ grid, grabCursor: true, breakpoints: { 700: { grid: { fill: 'column' } } } }, [
    [500, on],
    [800, { ...on, column: true }],
    [500, on],
  ]);
});
