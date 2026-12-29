// Regression for https://github.com/nolimits4web/swiper/issues/7797.
// With loop + freeMode + mousewheel in RTL, loopFix set the translate from the RTL-negated
// value, so the slider jumped to a wrong position every time slides were moved.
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
console.warn = () => {};
const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

const doc = win.document;
const CASES = [
  { name: 'equal slides', width: 300, widths: Array(8).fill(300), step: 50, params: {} },
  {
    // Mixed widths, so a wrong jump is not a multiple of one slide width
    name: 'auto width slides',
    width: 600,
    widths: [150, 200, 250, 150, 200, 250, 150, 200, 250],
    step: 30,
    params: { slidesPerView: 'auto', initialSlide: 2 },
  },
];

const sum = (values) => values.reduce((total, value) => total + value, 0);

// Scroll offset in the original slide order, so loopFix moving slides does not change it
function loopOffset(swiper, widths) {
  let rest = -(swiper.rtlTranslate ? -swiper.translate : swiper.translate);
  if (rest < 0) return NaN;
  for (const slide of swiper.slides) {
    const index = Number(slide.dataset.swiperSlideIndex);
    if (rest < widths[index]) return sum(widths.slice(0, index)) + rest;
    rest -= widths[index];
  }
  return NaN;
}

let failed = 0;
for (const { name, width, widths, step, params } of CASES) {
  for (const dir of ['ltr', 'rtl']) {
    for (const deltaY of [step, -step]) {
      const label = `${name}, ${dir}, wheel ${deltaY > 0 ? 'down' : 'up'}`;
      const el = doc.createElement('div');
      el.className = 'swiper';
      el.dir = dir;
      const wrapper = doc.createElement('div');
      wrapper.className = 'swiper-wrapper';
      for (const slideWidth of widths) {
        const slide = doc.createElement('div');
        slide.className = 'swiper-slide';
        slide.style.width = `${slideWidth}px`;
        wrapper.appendChild(slide);
      }
      el.appendChild(wrapper);
      doc.body.appendChild(el);
      const swiper = new Swiper(el, {
        width,
        height: 300,
        loop: true,
        freeMode: true,
        mousewheel: true,
        speed: 0,
        ...params,
      });

      const wheel = () =>
        swiper.slides[swiper.activeIndex].dispatchEvent(
          new win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY }),
        );

      try {
        const loopLength = sum(widths);
        // Settle first: a wheel up stops at the start edge before loopFix runs (also in LTR)
        wheel();
        let previous = loopOffset(swiper, widths);
        // Two full turns, so loopFix runs many times
        for (let i = 0; i < (loopLength / step) * 2; i += 1) {
          wheel();
          const current = loopOffset(swiper, widths);
          assert.equal(
            (current - previous + loopLength) % loopLength,
            (deltaY + loopLength) % loopLength,
            `wheel #${i + 1} moved from ${previous}px to ${current}px`,
          );
          previous = current;
        }
        console.log(`✓ ${label}`);
      } catch (error) {
        failed += 1;
        console.error(`✗ ${label}\n  ${error.message}`);
      } finally {
        swiper.destroy();
        el.remove();
      }
    }
  }
}

if (failed > 0) process.exit(1);
