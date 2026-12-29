// The slides of Swiper Element are in its light DOM, so their offsetLeft is counted from the host and
// includes its padding. It wasn't subtracted: slides got wrong visibility classes, and the effects
// that place slides on top of each other (fade, flip, cards) moved them by the padding.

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
// happy-dom has no Element.part
Object.defineProperty(win.Element.prototype, 'part', { get: () => ({ add() {} }) });

const { register } = await import('../../dist/swiper-element-bundle.mjs');
register();

const PADDING = 20;
const SLIDE = 150;

// happy-dom has no layout, so the offsets are the ones a browser reports: 2 slides fit in 300px
function createSwiper(params, { slots = false } = {}) {
  const container = document.createElement('swiper-container');
  container.setAttribute('init', 'false');
  for (let i = 0; i < 4; i += 1) {
    const slide = document.createElement(slots ? 'div' : 'swiper-slide');
    if (slots) slide.slot = `slide-${i}`;
    container.append(slide);
  }
  document.body.append(container);
  Object.assign(container, { width: 300, height: 100, speed: 0, watchSlidesProgress: true });
  Object.assign(container, params, { resizeObserver: false });
  Object.defineProperty(win.HTMLElement.prototype, 'offsetLeft', {
    configurable: true,
    get() {
      if (this.matches('.swiper')) return PADDING;
      if (!this.matches('swiper-slide')) return 0;
      const index = [...this.parentNode.children]
        .filter((el) => el.matches('swiper-slide'))
        .indexOf(this);
      // With `slide-N` slots, slides are in the wrapper in the shadow DOM
      return index * SLIDE + (slots ? 0 : PADDING);
    },
  });
  container.initialize();
  return container.swiper;
}

afterEach(() => {
  document.body.replaceChildren();
});

for (const slots of [false, true]) {
  test(`the padding is not a part of the slide offset (slide-N slots: ${slots})`, () => {
    const swiper = createSwiper({ slidesPerView: 2 }, { slots });
    assert.deepEqual(
      swiper.slides.map((slideEl) => slideEl.swiperSlideOffset),
      [0, 150, 300, 450],
    );
    const fullyVisible = () =>
      swiper.slides.map((slideEl) => slideEl.classList.contains('swiper-slide-fully-visible'));
    assert.deepEqual(fullyVisible(), [true, true, false, false]);
    swiper.slideTo(1);
    assert.deepEqual(fullyVisible(), [false, true, true, false]);
  });
}

test('the fade effect does not move slides by the padding', () => {
  const swiper = createSwiper({ effect: 'fade' });
  swiper.slides.forEach((slideEl, index) => {
    assert.equal(parseFloat(slideEl.style.transform.split('(')[1]) + index * SLIDE, 0);
  });
});
