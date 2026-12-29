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
const mounted = [];

function mount() {
  const elements = ['div', 'button'].map((tag) => {
    const el = document.createElement('div');
    el.className = 'swiper';
    el.innerHTML = `<div class="swiper-wrapper">${Array.from(
      { length: 4 },
      (_, index) => `<${tag} class="swiper-slide"><span>${index}</span></${tag}>`,
    ).join('')}</div>`;
    document.body.append(el);
    return el;
  });
  const thumbs = new Swiper(elements[1], {
    width: 600,
    height: 100,
    slidesPerView: 4,
    speed: 0,
    resizeObserver: false,
  });
  const main = new Swiper(elements[0], {
    width: 600,
    height: 200,
    speed: 0,
    resizeObserver: false,
    thumbs: { swiper: thumbs },
  });
  mounted.push(main, thumbs);
  return { main, thumbs };
}

function click(target, detail = 0) {
  target.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail }));
}

afterEach(() => {
  for (const swiper of mounted.splice(0)) {
    if (!swiper.destroyed) swiper.destroy();
  }
  document.body.replaceChildren();
});

test('a keyboard-style click activates a native button thumbnail and its descendants', () => {
  const { main, thumbs } = mount();
  click(thumbs.slides[1]);
  assert.equal(main.activeIndex, 1);
  click(thumbs.slides[2].firstElementChild);
  assert.equal(main.activeIndex, 2);
});

test('a click outside a thumbnail does not reuse the last pointer target', () => {
  const { main, thumbs } = mount();
  thumbs.updateClickedSlide(thumbs.slides[1]);
  click(thumbs.el);
  assert.equal(main.activeIndex, 0);
});

test('disabled or suppressed thumbnail clicks do not change the main slide', () => {
  const { main, thumbs } = mount();
  thumbs.disable();
  click(thumbs.slides[1]);
  assert.equal(main.activeIndex, 0);
  thumbs.enable();
  thumbs.allowClick = false;
  click(thumbs.slides[1]);
  assert.equal(main.activeIndex, 0);
});

test('pointer clicks are handled by the tap event only', () => {
  const { main, thumbs } = mount();
  click(thumbs.slides[2], 1);
  assert.equal(main.activeIndex, 0);
  thumbs.updateClickedSlide(thumbs.slides[3]);
  thumbs.emit('tap');
  assert.equal(main.activeIndex, 3);
  click(thumbs.slides[3], 1);
  assert.equal(main.activeIndex, 3);
});

test('destroying the main swiper releases its thumbnail handlers', () => {
  const { main, thumbs } = mount();
  main.destroy();
  click(thumbs.slides[1]);
  assert.equal(thumbs.clickedIndex, undefined);
  thumbs.updateClickedSlide(thumbs.slides[2]);
  thumbs.emit('tap');
});
