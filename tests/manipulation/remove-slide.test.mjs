// removeSlide() with several indexes keeps the active slide active, in any order of the indexes.
import assert from 'node:assert/strict';

import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window') continue;
  try {
    globalThis[key] = win[key];
  } catch {
    /* read-only global */
  }
}
globalThis.window = win;
const { default: Swiper } = await import('../../dist/swiper.mjs');
const { default: Manipulation } = await import('../../dist/modules/manipulation.mjs');

const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
const selections = [
  1,
  [1],
  [0, 1],
  [1, 0],
  [0, 1, 2],
  [2, 0, 1],
  [0, 5],
  [1, 1],
  [3, 1, 3],
  [4, 5],
];

function removeSlide(indexes, initialSlide) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${labels
    .map((label) => `<div class="swiper-slide">${label}</div>`)
    .join('')}</div>`;
  // no layout in happy-dom: every slide is as wide as the container
  el.querySelectorAll('.swiper-slide').forEach((slide) => {
    slide.getBoundingClientRect = () => ({ width: 300, height: 100 });
  });
  document.body.appendChild(el);
  const swiper = new Swiper(el, {
    modules: [Manipulation],
    width: 300,
    height: 100,
    speed: 0,
    initialSlide,
  });
  assert.equal(swiper.activeIndex, initialSlide);
  swiper.removeSlide(indexes);
  const result = {
    remaining: swiper.slides.map((slide) => slide.textContent),
    active: swiper.slides[swiper.activeIndex].textContent,
  };
  swiper.destroy(true, true);
  el.remove();
  return result;
}

for (const indexes of selections) {
  const removed = [indexes].flat();
  const remaining = labels.filter((_, index) => !removed.includes(index));
  labels.forEach((label, index) => {
    if (removed.includes(index)) return;
    assert.deepEqual(
      removeSlide(indexes, index),
      { remaining, active: label },
      `removeSlide(${JSON.stringify(indexes)}) with slide ${index} active`,
    );
  });
}
console.log('removeSlide() active slide cases passed');
win.happyDOM.abort();
