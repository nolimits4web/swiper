import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const name of ['document', 'HTMLElement', 'HTMLSlotElement', 'CustomEvent']) {
  globalThis[name] = win[name];
}
globalThis.window = win;
globalThis.requestAnimationFrame = win.requestAnimationFrame.bind(win);
globalThis.cancelAnimationFrame = win.cancelAnimationFrame.bind(win);

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

test('ignores a pending focus scroll after the swiper is destroyed', async (t) => {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">
    <div class="swiper-slide"><a href="/">First</a></div>
    <div class="swiper-slide"><a href="/">Second</a></div>
  </div>`;
  document.body.append(el);
  const swiper = new Swiper(el, { width: 300, height: 200, resizeObserver: false });
  const [first, second] = el.querySelectorAll('a');
  await setTimeout(110);

  const frames = [];
  t.mock.method(globalThis, 'requestAnimationFrame', (callback) => frames.push(callback));

  second.dispatchEvent(new win.FocusEvent('focus'));
  assert.equal(frames.length, 1);
  frames.shift()(0);
  assert.equal(swiper.activeIndex, 1);

  first.dispatchEvent(new win.FocusEvent('focus'));
  assert.equal(frames.length, 1);
  swiper.destroy();
  assert.doesNotThrow(() => frames.shift()(0));
});
