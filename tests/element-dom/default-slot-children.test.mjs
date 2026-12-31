// https://github.com/nolimits4web/swiper/issues/7872: elementChildren() did not expand default
// (unnamed) <slot> children inside a container like .swiper-wrapper, so Swiper initialized inside
// a custom Web Component projecting slides through <slot></slot> detected zero slides.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set([
  'Event',
  'CustomEvent',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLSlotElement',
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

const { default: Swiper } = await import('../../dist/swiper.mjs');

class SlottedCarousel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <div class="swiper">
        <div class="swiper-wrapper">
          <slot></slot>
          <slot name="ignored"></slot>
        </div>
      </div>
    `;
  }
}
customElements.define('test-slotted-carousel', SlottedCarousel);

class MixedCarousel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <div class="swiper">
        <div class="swiper-wrapper">
          <div class="swiper-slide">before</div>
          <slot></slot>
          <div class="swiper-slide">after</div>
        </div>
      </div>
    `;
  }
}
customElements.define('test-mixed-carousel', MixedCarousel);

class NestedOuterCarousel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `<test-slotted-carousel><slot></slot></test-slotted-carousel>`;
  }
}
customElements.define('test-nested-outer-carousel', NestedOuterCarousel);

class FallbackCarousel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <div class="swiper">
        <div class="swiper-wrapper">
          <slot><div class="swiper-slide">fallback</div></slot>
        </div>
      </div>
    `;
  }
}
customElements.define('test-fallback-carousel', FallbackCarousel);

afterEach(() => {
  document.body.replaceChildren();
});

test('detects .swiper-slide elements projected through a default <slot> and ignores named slots', (t) => {
  const host = document.createElement('test-slotted-carousel');
  host.innerHTML = `
    <div class="swiper-slide">Slide 1</div>
    <div class="swiper-slide">Slide 2</div>
    <div class="swiper-slide">Slide 3</div>
    <div class="not-a-slide">Ignored non-slide</div>
    <div slot="ignored" class="swiper-slide">Named slot slide</div>
  `;
  document.body.append(host);

  const swiperEl = host.shadowRoot.querySelector('.swiper');
  const swiper = new Swiper(swiperEl, { width: 300, height: 150, speed: 0 });
  t.after(() => {
    if (!swiper.destroyed) swiper.destroy();
  });

  assert.equal(swiper.slides.length, 3);
  assert.deepEqual(
    swiper.slides.map((el) => el.textContent.trim()),
    ['Slide 1', 'Slide 2', 'Slide 3'],
  );
  assert.equal(swiper.activeIndex, 0);
  assert.equal(swiper.slides[0].classList.contains('swiper-slide-active'), true);

  swiper.slideNext();
  assert.equal(swiper.activeIndex, 1);
  assert.equal(swiper.slides[1].classList.contains('swiper-slide-active'), true);
});

test('preserves DOM order when direct children and default <slot> coexist', (t) => {
  const host = document.createElement('test-mixed-carousel');
  host.innerHTML = `
    <div class="swiper-slide">slotted-1</div>
    <div class="swiper-slide">slotted-2</div>
  `;
  document.body.append(host);

  const swiper = new Swiper(host.shadowRoot.querySelector('.swiper'), {
    width: 300,
    height: 150,
    speed: 0,
  });
  t.after(() => {
    if (!swiper.destroyed) swiper.destroy();
  });

  assert.deepEqual(
    swiper.slides.map((el) => el.textContent.trim()),
    ['before', 'slotted-1', 'slotted-2', 'after'],
  );
});

test('flattens nested default <slot> forwarding across web components', (t) => {
  const outer = document.createElement('test-nested-outer-carousel');
  outer.innerHTML = `
    <div class="swiper-slide">nested-1</div>
    <div class="swiper-slide">nested-2</div>
  `;
  document.body.append(outer);

  const inner = outer.shadowRoot.querySelector('test-slotted-carousel');
  const swiper = new Swiper(inner.shadowRoot.querySelector('.swiper'), {
    width: 300,
    height: 150,
    speed: 0,
  });
  t.after(() => {
    if (!swiper.destroyed) swiper.destroy();
  });

  assert.deepEqual(
    swiper.slides.map((el) => el.textContent.trim()),
    ['nested-1', 'nested-2'],
  );
});

test('uses fallback <slot> children when unassigned and hides them when slides are slotted', (t) => {
  const emptyHost = document.createElement('test-fallback-carousel');
  document.body.append(emptyHost);
  const emptySwiper = new Swiper(emptyHost.shadowRoot.querySelector('.swiper'), {
    width: 300,
    height: 150,
    speed: 0,
  });
  t.after(() => {
    if (!emptySwiper.destroyed) emptySwiper.destroy();
  });
  assert.deepEqual(
    emptySwiper.slides.map((el) => el.textContent.trim()),
    ['fallback'],
  );

  const filledHost = document.createElement('test-fallback-carousel');
  filledHost.innerHTML = `<div class="swiper-slide">real-slide</div>`;
  document.body.append(filledHost);
  const filledSwiper = new Swiper(filledHost.shadowRoot.querySelector('.swiper'), {
    width: 300,
    height: 150,
    speed: 0,
  });
  t.after(() => {
    if (!filledSwiper.destroyed) filledSwiper.destroy();
  });
  assert.deepEqual(
    filledSwiper.slides.map((el) => el.textContent.trim()),
    ['real-slide'],
  );
});

test('detects slotted slides when initialized directly on the shadow host element', (t) => {
  const host = document.createElement('test-slotted-carousel');
  host.innerHTML = `
    <div class="swiper-slide">Host Slide 1</div>
    <div class="swiper-slide">Host Slide 2</div>
  `;
  document.body.append(host);

  const swiper = new Swiper(host, { width: 300, height: 150, speed: 0 });
  t.after(() => {
    if (!swiper.destroyed) swiper.destroy();
  });

  assert.deepEqual(
    swiper.slides.map((el) => el.textContent.trim()),
    ['Host Slide 1', 'Host Slide 2'],
  );
});

test('allows touch start on slotted slides with default touchEventsTarget="wrapper"', (t) => {
  const host = document.createElement('test-slotted-carousel');
  host.innerHTML = `
    <div class="swiper-slide"><span class="label">Slide 1</span></div>
    <div class="swiper-slide"><span class="label">Slide 2</span></div>
    <div slot="ignored" class="outside">Outside</div>
  `;
  document.body.append(host);

  const swiper = new Swiper(host.shadowRoot.querySelector('.swiper'), {
    width: 300,
    height: 150,
    speed: 0,
  });
  t.after(() => {
    if (!swiper.destroyed) swiper.destroy();
  });

  // In browsers, a composed pointerdown on a slotted descendant bubbles through <slot> to
  // wrapperEl with `target` set to the slotted element (happy-dom does not bubble light-DOM
  // events across shadow slots, so dispatch on wrapperEl with target overridden to match).
  const dispatchOnWrapper = (target) => {
    const down = new win.PointerEvent('pointerdown', {
      bubbles: true,
      composed: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: 200,
      clientY: 50,
    });
    Object.defineProperties(down, {
      target: { value: target },
      pageX: { value: 200 },
      pageY: { value: 50 },
    });
    swiper.onTouchStart(down);
  };

  dispatchOnWrapper(host.querySelector('.outside'));
  assert.notEqual(swiper.touchEventsData.isTouched, true);

  dispatchOnWrapper(host.querySelector('.label'));
  assert.equal(swiper.touchEventsData.isTouched, true);
});
