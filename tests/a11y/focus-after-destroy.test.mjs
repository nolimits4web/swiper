// Regression test for A11y focus handling when the slider is destroyed right after a slide
// gets focus.
//
// handleFocus schedules a requestAnimationFrame that reads swiper.params.loop. destroy() deletes
// swiper.params, so a frame that ran after destroy() threw
// "TypeError: Cannot read properties of undefined (reading 'loop')".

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

test('a focus frame that runs after destroy() does not throw', async () => {
  const frames = [];
  globalThis.requestAnimationFrame = (cb) => frames.push(cb);

  const el = document.createElement('div');
  el.className = 'swiper';
  const wrapper = document.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (let i = 0; i < 3; i += 1) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = `link ${i}`;
    slide.append(link);
    wrapper.append(slide);
  }
  el.append(wrapper);
  document.body.append(el);

  const swiper = new Swiper(el, { a11y: { enabled: true } });
  // handleFocus ignores focus within 100 ms of the last visibilitychange (set on init).
  await new Promise((resolve) => setTimeout(resolve, 150));
  const link = swiper.slides[2].querySelector('a');
  link.dispatchEvent(new win.FocusEvent('focus', { bubbles: false }));
  assert.ok(frames.length > 0, 'focusing a non-active slide schedules a frame');

  swiper.destroy();
  assert.doesNotThrow(() => frames.forEach((cb) => cb()));
});
