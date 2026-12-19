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
    // Some Node globals are read-only.
  }
}
globalThis.window = win;

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

function mount(t, sizes, dir = 'ltr') {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.dir = dir;
  el.innerHTML = '<div class="swiper-wrapper"></div>';
  document.body.append(el);

  // happy-dom does not lay out the slides. Supply their untransformed positions.
  let offset = 0;
  for (const [width, height] of sizes) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    slide.style.cssText = `width: ${width}px; box-sizing: border-box`;
    Object.defineProperties(slide, {
      offsetLeft: { value: dir === 'rtl' ? 400 - offset - width : offset },
      offsetWidth: { value: width },
      offsetHeight: { value: height },
    });
    el.firstElementChild.append(slide);
    offset += width;
  }

  const swiper = new Swiper(el, {
    width: 400,
    speed: 0,
    resizeObserver: false,
    slidesPerView: 'auto',
    autoHeight: true,
  });
  t.after(() => {
    swiper.destroy();
    el.remove();
  });
  return swiper;
}

for (const dir of ['ltr', 'rtl']) {
  test(`autoHeight includes a narrow last slide even when the previous slide stays active (${dir})`, (t) => {
    const swiper = mount(
      t,
      [
        [320, 100],
        [280, 80],
        [120, 160],
      ],
      dir,
    );
    assert.equal(swiper.wrapperEl.style.height, '100px');
    swiper.slideTo(2);
    assert.equal(swiper.activeIndex, 1);
    assert.equal(swiper.wrapperEl.style.height, '160px');
    swiper.slideTo(0);
    assert.equal(swiper.wrapperEl.style.height, '100px');
  });
}

test('autoHeight excludes the slide starting at the far edge of the viewport', (t) => {
  const swiper = mount(t, [
    [180, 80],
    [220, 120],
    [250, 240],
  ]);
  assert.equal(swiper.wrapperEl.style.height, '120px');
});

test('autoHeight includes a taller slide that is only partly in view', (t) => {
  const swiper = mount(t, [
    [300, 80],
    [250, 160],
  ]);
  assert.equal(swiper.wrapperEl.style.height, '160px');
});
