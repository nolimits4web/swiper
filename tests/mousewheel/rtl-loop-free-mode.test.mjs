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
const WIDTH = 300;
const SLIDES = 8;
const STEP = 50;

// Scroll offset in the original slide order, so loopFix moving slides does not change it
function loopOffset(swiper) {
  const offset = -(swiper.rtlTranslate ? -swiper.translate : swiper.translate);
  const slide = swiper.slides[Math.floor(offset / WIDTH)];
  if (!slide) return NaN;
  return Number(slide.dataset.swiperSlideIndex) * WIDTH + (offset % WIDTH);
}

let failed = 0;
for (const dir of ['ltr', 'rtl']) {
  for (const deltaY of [STEP, -STEP]) {
    const label = `${dir}, wheel ${deltaY > 0 ? 'down' : 'up'}`;
    const el = doc.createElement('div');
    el.className = 'swiper';
    el.dir = dir;
    const wrapper = doc.createElement('div');
    wrapper.className = 'swiper-wrapper';
    for (let i = 0; i < SLIDES; i += 1) {
      const slide = doc.createElement('div');
      slide.className = 'swiper-slide';
      wrapper.appendChild(slide);
    }
    el.appendChild(wrapper);
    doc.body.appendChild(el);
    const swiper = new Swiper(el, {
      width: WIDTH,
      height: 300,
      loop: true,
      freeMode: true,
      mousewheel: true,
      speed: 0,
    });

    const wheel = () =>
      swiper.slides[swiper.activeIndex].dispatchEvent(
        new win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY }),
      );

    try {
      const loopLength = SLIDES * WIDTH;
      // Settle first: a wheel up stops at the start edge before loopFix runs (also in LTR)
      wheel();
      let previous = loopOffset(swiper);
      // Two full turns, so loopFix runs many times
      for (let i = 0; i < (loopLength / STEP) * 2; i += 1) {
        wheel();
        const current = loopOffset(swiper);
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

if (failed > 0) process.exit(1);
