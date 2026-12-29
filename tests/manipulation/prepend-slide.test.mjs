// prependSlide([a, b]) must keep the given order at the beginning,
// matching the documented example (Slide 1 before Slide 2), for both
// the manipulation and virtual implementations.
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
const { default: Virtual } = await import('../../dist/modules/virtual.mjs');

function makeSwiper(params) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML =
    '<div class="swiper-wrapper">' +
    ['C', 'D'].map((label) => `<div class="swiper-slide">${label}</div>`).join('') +
    '</div>';
  document.body.appendChild(el);
  return new Swiper(el, { width: 300, height: 100, speed: 0, ...params });
}

// manipulation: HTML strings
{
  const swiper = makeSwiper({ modules: [Manipulation] });
  swiper.prependSlide(['<div class="swiper-slide">A</div>', '<div class="swiper-slide">B</div>']);
  assert.deepEqual(
    [...swiper.slides].map((slide) => slide.textContent),
    ['A', 'B', 'C', 'D'],
  );
  swiper.destroy(true, true);
}

// manipulation: elements
{
  const swiper = makeSwiper({ modules: [Manipulation] });
  const make = (label) => {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.textContent = label;
    return slide;
  };
  swiper.prependSlide([make('A'), make('B')]);
  assert.deepEqual(
    [...swiper.slides].map((slide) => slide.textContent),
    ['A', 'B', 'C', 'D'],
  );
  swiper.destroy(true, true);
}

// virtual
{
  const swiper = makeSwiper({
    modules: [Virtual],
    virtual: { enabled: true, slides: ['C', 'D'] },
  });
  swiper.virtual.prependSlide(['A', 'B']);
  assert.deepEqual(swiper.virtual.slides, ['A', 'B', 'C', 'D']);
  swiper.destroy(true, true);
}

console.log('prepend-slide: ok');
