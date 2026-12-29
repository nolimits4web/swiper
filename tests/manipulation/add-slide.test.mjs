// addSlide() takes HTML strings as well as elements, like appendSlide() and prependSlide().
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

const html = (label) => `<div class="swiper-slide">${label}</div>`;
const element = (label) => {
  const slide = document.createElement('div');
  slide.className = 'swiper-slide';
  slide.textContent = label;
  return slide;
};

function addSlide(index, slides) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${['A', 'B', 'C'].map(html).join('')}</div>`;
  document.body.appendChild(el);
  const swiper = new Swiper(el, { modules: [Manipulation], width: 300, height: 100, speed: 0 });
  swiper.addSlide(index, slides);
  const labels = swiper.slides.map((slide) => slide.textContent);
  const text = swiper.wrapperEl.textContent;
  swiper.destroy(true, true);
  el.remove();
  return { labels, text };
}

for (const create of [element, html]) {
  assert.deepEqual(addSlide(1, create('X')), { labels: ['A', 'X', 'B', 'C'], text: 'AXBC' });
  assert.deepEqual(addSlide(2, [create('X'), create('Y')]), {
    labels: ['A', 'B', 'X', 'Y', 'C'],
    text: 'ABXYC',
  });
}
assert.deepEqual(addSlide(1, [html('X'), element('Y')]), {
  labels: ['A', 'X', 'Y', 'B', 'C'],
  text: 'AXYBC',
});
// a string without an element adds nothing
assert.deepEqual(addSlide(1, ['text', html('X')]), { labels: ['A', 'X', 'B', 'C'], text: 'AXBC' });

// existing slides are kept when a Trusted Types policy does not allow parsing the string
globalThis.trustedTypes = {
  createPolicy() {
    throw new TypeError('Policy "html" disallowed.');
  },
};
const el = document.createElement('div');
el.innerHTML = `<div class="swiper-wrapper">${['A', 'B', 'C'].map(html).join('')}</div>`;
document.body.appendChild(el);
const swiper = new Swiper(el, { modules: [Manipulation], width: 300, height: 100, speed: 0 });
assert.throws(() => swiper.addSlide(1, html('X')), /disallowed/);
assert.equal(swiper.wrapperEl.textContent, 'ABC');
swiper.destroy(true, true);
delete globalThis.trustedTypes;

console.log('addSlide() HTML string cases passed');
win.happyDOM.abort();
