// Regression for https://github.com/nolimits4web/swiper/issues/7994.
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

function check({ widths, heights, target, expected, ...options }) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = '<div class="swiper-wrapper"></div>';
  const wrapper = el.firstElementChild;
  let offset = 0;
  widths.forEach((width, index) => {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.style.width = `${width}px`;
    Object.defineProperties(slide, {
      offsetWidth: { value: width },
      clientWidth: { value: width },
      offsetHeight: { value: heights[index] },
      offsetLeft: { value: offset },
    });
    wrapper.appendChild(slide);
    offset += width;
  });
  document.body.appendChild(el);
  const swiper = new Swiper(el, {
    width: 300,
    height: 100,
    slidesPerView: 'auto',
    autoHeight: true,
    speed: 0,
    ...options,
  });
  if (target !== undefined) swiper.slideTo(target, 0);
  assert.equal(
    wrapper.style.height,
    `${expected}px`,
    JSON.stringify({ widths, heights, target, ...options }),
  );
  swiper.destroy(true, true);
  el.remove();
}

for (const watchSlidesProgress of [false, true]) {
  check({
    widths: [300, 300, 100],
    heights: [100, 120, 250],
    target: 2,
    expected: 250,
    watchSlidesProgress,
  });
  check({
    widths: [300, 300, 100],
    heights: [100, 250, 120],
    target: 2,
    expected: 250,
    watchSlidesProgress,
  });
  check({
    widths: [100, 200, 300],
    heights: [100, 250, 120],
    expected: 250,
    watchSlidesProgress,
  });
}
check({
  widths: [300, 300, 300],
  heights: [100, 120, 250],
  target: 2,
  expected: 250,
  slidesPerView: 1,
});
win.happyDOM.abort();
console.log('auto-height visible-slide cases passed');
