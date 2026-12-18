// autoplay.toggleEl: a play/pause button for autoplay (#7640).
//
// WCAG 2.2.2 (Pause, Stop, Hide) asks for a way to stop content that moves on its own. A click
// on toggleEl stops autoplay when it runs and starts it when it is stopped. The element gets
// toggleStoppedClass while autoplay is stopped, and the A11y module labels it by state and makes
// a non-button element work from the keyboard.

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

let swiper;

function createSwiper(toggleTag, params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const wrapper = document.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (let i = 0; i < 3; i += 1) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    wrapper.append(slide);
  }
  const toggle = document.createElement(toggleTag);
  toggle.className = 'autoplay-toggle';
  el.append(wrapper, toggle);
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  swiper = new Swiper(el, {
    speed: 0,
    resizeObserver: false,
    autoplay: { delay: 10000, toggleEl: '.autoplay-toggle' },
    ...params,
  });
  return { swiper, toggle };
}

const keydown = (el, key, keyCode) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'keyCode', { get: () => keyCode });
  el.dispatchEvent(event);
  return event;
};

afterEach(() => {
  if (swiper && !swiper.destroyed) swiper.destroy();
  swiper = undefined;
  document.body.replaceChildren();
});

test('a click on the toggle stops and starts autoplay', () => {
  const { swiper: s, toggle } = createSwiper('button');
  assert.ok(s.autoplay.toggleEl === toggle);
  assert.equal(s.autoplay.running, true);
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), false);

  toggle.click();
  assert.equal(s.autoplay.running, false);
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), true);

  toggle.click();
  assert.equal(s.autoplay.running, true);
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), false);
});

test('the toggle follows autoplay started and stopped by other means', () => {
  const { swiper: s, toggle } = createSwiper('button');
  s.autoplay.stop();
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), true);
  assert.equal(toggle.getAttribute('aria-label'), 'Start automatic slide show');
  s.autoplay.start();
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), false);
  assert.equal(toggle.getAttribute('aria-label'), 'Stop automatic slide show');
});

test('toggleStoppedClass and the a11y messages can be changed', () => {
  const { swiper: s, toggle } = createSwiper('button', {
    autoplay: { delay: 10000, toggleEl: '.autoplay-toggle', toggleStoppedClass: 'is-stopped' },
    a11y: { autoplayStopMessage: 'Pause', autoplayStartMessage: 'Play' },
  });
  assert.equal(toggle.getAttribute('aria-label'), 'Pause');
  toggle.click();
  assert.equal(s.autoplay.running, false);
  assert.equal(toggle.classList.contains('is-stopped'), true);
  assert.equal(toggle.getAttribute('aria-label'), 'Play');
});

test('a toggle passed as an element works the same', () => {
  const toggle = document.createElement('button');
  document.body.append(toggle);
  const { swiper: s } = createSwiper('span', {
    autoplay: { delay: 10000, toggleEl: toggle },
  });
  assert.ok(s.autoplay.toggleEl === toggle);
  toggle.click();
  assert.equal(s.autoplay.running, false);
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), true);
});

test('a11y gives a <button> toggle a label but no role or tabindex', () => {
  const { toggle } = createSwiper('button');
  assert.equal(toggle.getAttribute('aria-label'), 'Stop automatic slide show');
  assert.equal(toggle.hasAttribute('role'), false);
  assert.equal(toggle.hasAttribute('tabindex'), false);
});

test('a non-button toggle gets role, tabindex and works with Enter and Space', () => {
  const { swiper: s, toggle } = createSwiper('div');
  assert.equal(toggle.getAttribute('role'), 'button');
  assert.equal(toggle.getAttribute('tabindex'), '0');
  assert.equal(toggle.getAttribute('aria-label'), 'Stop automatic slide show');

  keydown(toggle, 'Enter', 13);
  assert.equal(s.autoplay.running, false);
  assert.equal(toggle.getAttribute('aria-label'), 'Start automatic slide show');

  const space = keydown(toggle, ' ', 32);
  assert.equal(space.defaultPrevented, true);
  assert.equal(s.autoplay.running, true);
  assert.equal(toggle.getAttribute('aria-label'), 'Stop automatic slide show');

  keydown(toggle, 'a', 65);
  assert.equal(s.autoplay.running, true);
});

test('destroy() detaches the toggle and removes the stopped class', () => {
  const { swiper: s, toggle } = createSwiper('div');
  toggle.click();
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), true);
  s.destroy();
  assert.equal(toggle.classList.contains('swiper-autoplay-stopped'), false);
  // Clicks and keys after destroy must not throw or reach the destroyed instance.
  toggle.click();
  keydown(toggle, 'Enter', 13);
});

test('no toggleEl keeps autoplay as before', () => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = '<div class="swiper-wrapper"><div class="swiper-slide"></div></div>';
  document.body.append(el);
  swiper = new Swiper(el, { speed: 0, resizeObserver: false, autoplay: { delay: 10000 } });
  assert.equal(swiper.autoplay.toggleEl, null);
  assert.equal(swiper.autoplay.running, true);
});
