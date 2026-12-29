// https://github.com/nolimits4web/swiper/issues/7863: with autoHeight, content in dvh units grows when
// the mobile browser hides its URL bar, but the wrapper kept its height in px and cut it off. The
// ResizeObserver doesn't report it, because the size of the container stays the same.
//
// happy-dom has no layout, so the sizes are stubbed, and its ResizeObserver never reports anything.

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

const { default: Swiper } = await import('../../dist/swiper.mjs');

const stub = (target, name, get) =>
  Object.defineProperty(target, name, { configurable: true, get });

// The slide takes half of the viewport height
function createSwiper(t, params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = '<div class="swiper-wrapper"><div class="swiper-slide"></div></div>';
  document.body.append(el);
  const state = { viewport: 600, hidden: false };
  stub(win, 'innerHeight', () => state.viewport);
  stub(el, 'offsetWidth', () => (state.hidden ? 0 : 300));
  stub(el.querySelector('.swiper-slide'), 'offsetHeight', () =>
    state.hidden ? 0 : state.viewport / 2,
  );
  const swiper = new Swiper(el, { autoHeight: true, width: 300, height: 300, speed: 0, ...params });
  const { wrapperEl } = swiper;
  t.after(() => {
    if (!swiper.destroyed) swiper.destroy();
    el.remove();
  });
  return {
    swiper,
    state,
    height: () => wrapperEl.style.height,
    resizeViewport(viewport) {
      state.viewport = viewport;
      win.dispatchEvent(new win.Event('resize'));
    },
  };
}

test('autoHeight follows the viewport height', (t) => {
  const { height, resizeViewport } = createSwiper(t);
  assert.equal(height(), '300px');
  resizeViewport(700);
  assert.equal(height(), '350px');
  resizeViewport(600);
  assert.equal(height(), '300px');
});

test('a hidden slider keeps its height', (t) => {
  const { state, height, resizeViewport } = createSwiper(t);
  state.hidden = true;
  resizeViewport(700);
  assert.equal(height(), '300px');
});

test('updateOnWindowResize: false is respected', (t) => {
  const { height, resizeViewport } = createSwiper(t, { updateOnWindowResize: false });
  resizeViewport(700);
  assert.equal(height(), '300px');
});

test('the wrapper gets no height without autoHeight', (t) => {
  const { height, resizeViewport } = createSwiper(t, { autoHeight: false });
  resizeViewport(700);
  assert.equal(height(), '');
});

test('nothing happens after destroy()', (t) => {
  const { swiper, height, resizeViewport } = createSwiper(t);
  swiper.destroy();
  resizeViewport(700);
  assert.equal(height(), '');
});
