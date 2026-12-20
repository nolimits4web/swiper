// Real-DOM regression test for https://github.com/nolimits4web/swiper/issues/8008 and
// https://github.com/nolimits4web/swiper/issues/8253 (second part, see below)
//
// With loop mode and only a few slides, forward navigation (slideNext(), the next button,
// swiping forward) got stuck while backward navigation kept working. The cards effect hit it
// by default with fewer than 5 slides, but it is not specific to cards: anything that makes
// loopFix's buffer (loopedSlides) large relative to the slide count triggers it, e.g. a
// user-set loopAdditionalSlides with the regular slide effect.
//
// Root cause (src/core/loop/loopFix.ts): loopFix prepends when the active slide is within
// loopedSlides of the start and appends when it is within loopedSlides of the end. When
// slides.length < slidesPerView + 2 * loopedSlides those ranges overlap, the prepend branch
// always wins, and no slide is ever appended in front of the active one.
//
// Fix: when the slides can't hold loopedSlides on each side of the view, loopFix shrinks it
// to what they can hold with one slide to spare (rounded down to whole groups). The spare
// slide matters for dragging in a real browser: without it the forward loopFix in onTouchMove
// fires right at drag start and appends the active slide (happy-dom can't show that, it has
// no layout). Sliders with enough slides are unaffected.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Window } from 'happy-dom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', '..', 'dist');
const dist = (p) => path.join(distDir, p);

if (!fs.existsSync(distDir)) {
  console.error('dist/ missing — run `npm run build:prod` first.');
  process.exit(1);
}

const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set(['Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'ShadowRoot']);
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window' && !FORCE.has(key)) continue;
  try {
    globalThis[key] = win[key];
  } catch {
    /* read-only global (e.g. navigator) — not needed for this test */
  }
}
globalThis.window = win;

// Most configs here are below the slide count the loop warning asks for (it fires on every
// loopFix, not just on init); that warning is covered by loop-warning.test.mjs
const originalWarn = console.warn;
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('Swiper Loop Warning')) return;
  originalWarn(...args);
};

const { default: Swiper } = await import(dist('swiper-bundle.mjs'));

const doc = win.document;
const WIDTH = 300;

function mountSwiper({ params = {}, slideCount }) {
  const el = doc.createElement('div');
  el.className = 'swiper';
  const wrapper = doc.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (let i = 1; i <= slideCount; i += 1) {
    const slide = doc.createElement('div');
    slide.className = 'swiper-slide';
    slide.textContent = `Slide ${i}`;
    wrapper.appendChild(slide);
  }
  el.appendChild(wrapper);
  const prevEl = doc.createElement('div');
  prevEl.className = 'swiper-button-prev';
  const nextEl = doc.createElement('div');
  nextEl.className = 'swiper-button-next';
  el.append(prevEl, nextEl);
  doc.body.appendChild(el);
  const swiper = new Swiper(el, {
    width: WIDTH,
    height: 300,
    loop: true,
    speed: 0,
    threshold: 0,
    navigation: { prevEl, nextEl },
    ...params,
  });
  return { el, swiper, prevEl, nextEl };
}

const pointer = (target, type, x) => {
  const event = new win.PointerEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'touch',
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: 50,
  });
  Object.defineProperties(event, { pageX: { value: x }, pageY: { value: 50 } });
  target.dispatchEvent(event);
};

const swipe = (target, fromX, toX) => {
  pointer(target, 'pointerdown', fromX);
  pointer(target, 'pointermove', Math.round((fromX + toX) / 2));
  pointer(target, 'pointermove', toX);
  pointer(target, 'pointerup', toX);
};

let failed = 0;
let passed = 0;
async function check(label, fn) {
  let el;
  try {
    el = await fn();
    passed += 1;
    console.log(`  ok  ${label}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL  ${label}`);
    console.log(`        ${err.message}`);
  } finally {
    if (el && el.remove) el.remove();
  }
}

// Walks two full cycles forward, then two full cycles back, checking realIndex at each step
function assertCycles(swiper, count, step, goNext, goPrev) {
  const groups = count / step;
  for (let i = 1; i <= groups * 2; i += 1) {
    goNext();
    assert.equal(swiper.realIndex, (i * step) % count, `realIndex after forward step ${i}`);
  }
  for (let i = 1; i <= groups * 2; i += 1) {
    goPrev();
    assert.equal(
      swiper.realIndex,
      ((groups * 2 - i) * step) % count,
      `realIndex after backward step ${i}`,
    );
  }
}

const configs = [
  { name: 'cards', params: { effect: 'cards' }, counts: [2, 3, 4, 5, 6, 7, 8, 9, 10] },
  {
    name: 'cards (rotate: false)',
    params: { effect: 'cards', cardsEffect: { rotate: false } },
    counts: [2, 3, 4, 5, 6, 7, 8],
  },
  {
    name: 'centeredSlides + loopAdditionalSlides: 3',
    params: { centeredSlides: true, loopAdditionalSlides: 3 },
    counts: [2, 3, 4, 5, 6, 8, 10],
  },
  {
    name: 'loopAdditionalSlides: 3',
    params: { loopAdditionalSlides: 3 },
    counts: [2, 3, 4, 5, 6, 8, 10],
  },
  {
    name: 'slidesPerView: 3 + centeredSlides + loopAdditionalSlides: 2',
    params: { slidesPerView: 3, centeredSlides: true, loopAdditionalSlides: 2 },
    counts: [4, 5, 6, 8, 10],
  },
  {
    name: 'slidesPerView: 2 + slidesPerGroup: 2 + loopAdditionalSlides: 2',
    params: { slidesPerView: 2, slidesPerGroup: 2, loopAdditionalSlides: 2 },
    counts: [4, 6, 8, 10],
    step: 2,
  },
];

console.log('\nLoop navigation with few slides regression test (happy-dom, #8008)\n');

for (const { name, params, counts, step = 1 } of configs) {
  for (const count of counts) {
    await check(`${name}, ${count} slides: slideNext() / slidePrev() loop both ways`, () => {
      const { el, swiper } = mountSwiper({ params, slideCount: count });
      assert.equal(swiper.realIndex, 0, 'initial realIndex must be 0');
      assertCycles(
        swiper,
        count,
        step,
        () => assert.equal(swiper.slideNext(0), true, 'slideNext() must succeed'),
        () => assert.equal(swiper.slidePrev(0), true, 'slidePrev() must succeed'),
      );
      return el;
    });

    await check(`${name}, ${count} slides: navigation buttons loop both ways`, () => {
      const { el, swiper, prevEl, nextEl } = mountSwiper({ params, slideCount: count });
      assertCycles(
        swiper,
        count,
        step,
        () => nextEl.click(),
        () => prevEl.click(),
      );
      return el;
    });

    await check(`${name}, ${count} slides: swiping moves forward and back`, () => {
      const { el, swiper } = mountSwiper({ params, slideCount: count });
      // a bit more than half a slide, so it is a long swipe of exactly one slide (group)
      const distance = Math.round((WIDTH / (params.slidesPerView ?? 1)) * 0.6);
      const center = WIDTH / 2;
      swipe(el.querySelector('.swiper-slide-active'), center + distance / 2, center - distance / 2);
      assert.equal(swiper.realIndex, step % count, 'swipe forward must advance');
      swipe(el.querySelector('.swiper-slide-active'), center - distance / 2, center + distance / 2);
      assert.equal(swiper.realIndex, 0, 'swipe backward must go back');
      return el;
    });
  }
}

// https://github.com/nolimits4web/swiper/issues/8253: centeredSlides with slidesPerView > 1 and
// few slides left part of the view empty (a slide missing on one side). The view is
// [-translate, -translate + size] in wrapper coordinates and must stay within the slides,
// after init, slideNext()/slidePrev() and slideToLoop() between any two slides (slideToLoop
// used to rearrange slides that already fit, and to append too few for far jumps).
const viewFits = (swiper) => {
  const slideSize = swiper.slidesSizesGrid[0];
  const space = swiper.params.spaceBetween;
  const slidesEnd = swiper.slides.length * (slideSize + space) - space;
  return -swiper.translate >= -1 && -swiper.translate + swiper.size <= slidesEnd + 1;
};
const order = (swiper) => swiper.slides.map((slide) => slide.textContent).join(' ');
const nextFrames = () => new Promise((resolve) => setTimeout(resolve, 20));

console.log('\nCentered loop with few slides keeps the view filled (happy-dom, #8253)\n');

for (const [count, slidesPerView] of [
  [6, 4],
  [7, 4],
  [8, 4],
  [6, 3.5],
  [5, 3],
]) {
  const params = { centeredSlides: true, slidesPerView, spaceBetween: 30, width: 720 };

  await check(
    `slidesPerView ${slidesPerView}, ${count} slides: navigation keeps the view filled`,
    () => {
      const { el, swiper } = mountSwiper({ params, slideCount: count });
      assert.ok(viewFits(swiper), `gap after init (${order(swiper)})`);
      for (const [label, go] of [
        ['slideNext', () => swiper.slideNext(0)],
        ['slidePrev', () => swiper.slidePrev(0)],
      ]) {
        for (let i = 1; i <= count * 2; i += 1) {
          go();
          assert.ok(viewFits(swiper), `gap after ${label} #${i} (${order(swiper)})`);
        }
      }
      return el;
    },
  );

  await check(
    `slidesPerView ${slidesPerView}, ${count} slides: slideToLoop between any slides`,
    async () => {
      const { el, swiper } = mountSwiper({ params, slideCount: count });
      for (let from = 0; from < count; from += 1) {
        for (let to = 0; to < count; to += 1) {
          swiper.slideToLoop(from, 0);
          await nextFrames();
          swiper.slideToLoop(to, 0);
          await nextFrames();
          assert.equal(
            swiper.realIndex,
            to,
            `slideToLoop ${from} -> ${to} landed on ${swiper.realIndex}`,
          );
          assert.ok(viewFits(swiper), `gap after slideToLoop ${from} -> ${to} (${order(swiper)})`);
        }
      }
      return el;
    },
  );
}

console.log('\nLoop with slide offsets (happy-dom, #8308)\n');

// happy-dom has no Web Animations API or layout. Record the applied translation.
const translations = new WeakMap();
function animate(frames, options) {
  assert.equal(options.fill, 'both');
  assert.deepEqual(frames[0], frames[1]);
  translations.set(this, frames[0]);
  return { cancel: () => translations.delete(this) };
}
const translation = (slide) => parseFloat(translations.get(slide)?.left) || 0;

const offsetParams = {
  width: 375,
  slidesPerView: 1,
  spaceBetween: 12,
  slidesOffsetBefore: 24,
  slidesOffsetAfter: 24,
};

function mountOffsetLoop({ count = 6, dir = 'ltr', ...params } = {}) {
  const { el, swiper } = mountSwiper({
    slideCount: count,
    params: { ...offsetParams, ...params, init: false },
  });
  el.dir = dir;
  Object.defineProperty(el, 'offsetWidth', { get: () => swiper.params.width });
  for (const slide of el.querySelectorAll('.swiper-slide')) {
    slide.animate = animate;
    if (!params.watchSlidesProgress) continue;
    Object.defineProperty(slide, 'offsetLeft', {
      get() {
        const width = parseFloat(slide.style.width);
        const { marginLeft, marginRight } = slide.style;
        const gap = parseFloat(dir === 'rtl' ? marginLeft : marginRight) || 0;
        const x = Array.from(slide.parentNode.children).indexOf(slide) * (width + gap);
        // In RTL a declared right: 0 takes precedence over left.
        if (dir === 'rtl') {
          const right = parseFloat(translations.get(slide)?.right) || 0;
          return Math.round(swiper.size - width - x - right);
        }
        return Math.round(x + translation(slide));
      },
    });
  }
  swiper.init();
  return swiper;
}

function checkOffset(label, options, run) {
  return check(label, async () => {
    const swiper = mountOffsetLoop(options);
    const { el } = swiper;
    try {
      await run(swiper);
    } finally {
      if (!swiper.destroyed) swiper.destroy();
      el.remove();
    }
  });
}

const nextFrame = () => new Promise(requestAnimationFrame);
const lockDuringTransition = { preventInteractionOnTransition: true };

function advance(swiper, steps) {
  for (let i = 0; i < steps; i += 1) swiper.slideNext();
}

function resize(swiper, width, params = {}) {
  Object.assign(swiper.params, params, { width });
  swiper.emit('resize');
}

function endTransition(swiper) {
  assert.equal(swiper.animating, true);
  swiper.wrapperEl.dispatchEvent(new win.Event('transitionend'));
  assert.equal(swiper.animating, false);
}

function tap(slide, x) {
  pointer(slide, 'pointerdown', x);
  pointer(slide, 'pointerup', x);
}

function assertVisible(swiper, ...numbers) {
  const visible = swiper.visibleSlides.map((slide) => slide.textContent).sort();
  assert.deepEqual(
    visible,
    numbers.map((n) => `Slide ${n}`),
  );
}

function assertOffsetView(swiper, translate = swiper.translate, realIndex = swiper.realIndex) {
  const { slides, slidesSizesGrid, size } = swiper;
  const visible = slides
    .map((slide, i) => {
      const width = slidesSizesGrid[i];
      const x = i * (width + offsetParams.spaceBetween) + translate + translation(slide);
      return [slide.textContent, x, width];
    })
    .filter(([, x, width]) => x + width > 0 && x < size)
    .sort((a, b) => a[1] - b[1]);
  const label = (i) => `Slide ${((i + slides.length) % slides.length) + 1}`;
  const width = size - 48;
  assert.deepEqual(visible, [
    [label(realIndex - 1), 12 - width, width],
    [label(realIndex), 24, width],
    [label(realIndex + 1), size - 12, width],
  ]);
}

for (const count of [6, 4, 3]) {
  await checkOffset(`${count} slides: both offsets stay filled`, { count }, (swiper) => {
    assert.equal(swiper.realIndex, 0);
    assertOffsetView(swiper);
    for (const method of ['slideNext', 'slidePrev']) {
      for (let i = 1; i <= count; i += 1) {
        swiper[method]();
        assert.equal(swiper.realIndex, method === 'slideNext' ? i % count : count - i);
        assertOffsetView(swiper);
      }
    }
  });
}

await checkOffset('slide 4 has the same neighbors in both directions', { speed: 300 }, (swiper) => {
  const expected = [1, 2, 3, 4, 5, 0, 5, 4, 3];
  for (const [i, index] of expected.entries()) {
    const moved = i < 6 ? swiper.slideNext() : swiper.slidePrev();
    assert.equal(moved, true);
    endTransition(swiper);
    assert.equal(swiper.realIndex, index);
    assertOffsetView(swiper);
  }
});

await checkOffset(
  'vertical loop shows the next slide below',
  { height: 375, direction: 'vertical' },
  (swiper) => {
    advance(swiper, 3);
    assert.equal(translations.get(swiper.slides[0]).top, '2034px');
  },
);

await checkOffset('resize keeps both neighbors before and after paint', {}, async (swiper) => {
  advance(swiper, 3);
  for (const width of [812, 375]) {
    resize(swiper, width);
    assert.equal(swiper.size, width);
    assert.equal(swiper.realIndex, 3);
    assertOffsetView(swiper);
    await nextFrame();
    assertOffsetView(swiper);
  }
});

await checkOffset('restoring offsets on resize restores the next slide', {}, (swiper) => {
  advance(swiper, 3);
  resize(swiper, 812, { slidesOffsetBefore: 0, slidesOffsetAfter: 0 });
  resize(swiper, 375, offsetParams);
  assertOffsetView(swiper);
});

await checkOffset('resize keeps the locked target', lockDuringTransition, async (swiper) => {
  advance(swiper, 2);
  swiper.slideNext(300);
  await nextFrame();
  assert.equal(swiper.animating, true);
  assert.equal(swiper.slideTo(1, 0), false);
  resize(swiper, 812);
  assert.equal(swiper.realIndex, 3);
  assertOffsetView(swiper);
});

await checkOffset(
  'resize at transition start releases the lock',
  lockDuringTransition,
  async (swiper) => {
    swiper.once('beforeTransitionStart', () => resize(swiper, 812));
    swiper.slideNext(300);
    await Promise.resolve();
    assert.equal(swiper.animating, false);
    assertOffsetView(swiper);
    assert.equal(swiper.slideNext(), true);
    assert.equal(swiper.realIndex, 2);
  },
);

await checkOffset('same-width resize preserves slideNextTransitionEnd', {}, (swiper) => {
  let ends = 0;
  swiper.on('slideNextTransitionEnd', () => {
    ends += 1;
  });
  swiper.wrapperEl.addEventListener('transitionend', () => swiper.emit('resize'), { once: true });
  swiper.slideNext(300);
  endTransition(swiper);
  assert.equal(ends, 1);
});

await checkOffset('resize after a reorder keeps the target active', {}, (swiper) => {
  advance(swiper, 2);
  swiper.slideNext(300);
  swiper.loopFix({ direction: 'next', slideTo: false });
  resize(swiper, 812);
  assert.equal(swiper.realIndex, 3);
  assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 4');
  assert.equal(swiper.el.querySelector('.swiper-slide-active').textContent, 'Slide 4');
  assertOffsetView(swiper);
  swiper.slideNext();
  assert.equal(swiper.realIndex, 4);
});

await checkOffset(
  'reversing after resize emits slidePrevTransitionEnd',
  lockDuringTransition,
  (swiper) => {
    const events = [];
    swiper.on('slidePrevTransitionEnd', () => events.push('prev'));
    swiper.on('slideNextTransitionEnd', () => events.push('next'));
    swiper.slideNext(300, false);
    resize(swiper, 812);
    swiper.slidePrev(300);
    endTransition(swiper);
    assert.deepEqual(events, ['prev']);
  },
);

await checkOffset('resize preserves a locked translateTo', lockDuringTransition, (swiper) => {
  const target = swiper.maxTranslate();
  swiper.translateTo(target, 300);
  resize(swiper, 812);
  assert.equal(swiper.animating, true);
  assert.equal(swiper.translate, target);
  endTransition(swiper);
  assert.equal(swiper.slideNext(), true);
});

await checkOffset(
  'resize restores direction locks before callbacks',
  {
    ...lockDuringTransition,
    allowSlidePrev: false,
  },
  (swiper) => {
    let allowed;
    let nativeEnds = 0;
    swiper.wrapperEl.addEventListener('transitionend', () => {
      nativeEnds += 1;
    });
    swiper.on('slideNextTransitionEnd', () => {
      allowed = swiper.allowSlidePrev;
      swiper.slidePrev(0);
    });
    swiper.slideNext(300);
    resize(swiper, 812);
    assert.equal(allowed, false);
    assert.equal(nativeEnds, 0);
    assert.equal(swiper.realIndex, 1);
  },
);

await checkOffset('resize respects allowSlidePrev', { allowSlidePrev: false }, (swiper) => {
  swiper.slideNext();
  swiper.once('slideChange', () => swiper.slidePrev(0));
  resize(swiper, 812);
  assert.equal(swiper.realIndex, 1);
});

await checkOffset(
  'resize updates visibility even when progress is unchanged',
  {
    watchSlidesProgress: true,
    slidesOffsetAfter: 51,
    spaceBetween: '5%',
  },
  (swiper) => {
    swiper.slideNext(300);
    assert.equal(swiper.visibleSlides.length, 3);
    resize(swiper, 675);
    assert.equal(swiper.visibleSlides.length, 2);
  },
);

await checkOffset('offsets larger than the container do not wrap', { width: 20 }, (swiper) => {
  swiper.setTranslate(24);
  assert.equal(translation(swiper.slides[0]), 0);
});

await checkOffset(
  'fractional gaps keep the active slide fully visible',
  {
    slidesOffsetBefore: 0,
    slidesOffsetAfter: 40,
    spaceBetween: '5%',
    watchSlidesProgress: true,
  },
  (swiper) => {
    advance(swiper, 5);
    assert.equal(swiper.el.querySelector('.swiper-slide-fully-visible')?.textContent, 'Slide 6');
  },
);

for (const [label, params, expected] of [
  ['fractional gaps with roundLengths', { spaceBetween: 0.5, roundLengths: true }, 6 * 327.5],
  ['zero offset from a function', { spaceBetween: -2, slidesOffsetAfter: () => 0 }, 0],
]) {
  await checkOffset(`last snap: ${label}`, params, (swiper) => {
    swiper.slideTo(5);
    assert.equal(translation(swiper.slides[0]), expected);
  });
}

for (const params of [
  { virtualTranslate: true },
  { slidesPerGroup: 3 },
  { slidesOffsetAfter: 12 },
]) {
  await checkOffset(`no shift with ${Object.keys(params)[0]}`, params, (swiper) => {
    advance(swiper, 3);
    assert.equal(translation(swiper.slides[0]), 0);
  });
}

for (const [options, index, x] of [
  [{ count: 4, slidesOffsetBefore: 180, slidesOffsetAfter: 36 }, 3, 351],
  [{ speed: 300, slidesOffsetBefore: 0, slidesOffsetAfter: 210 }, 4, 354],
]) {
  const params = { ...options, allowSlidePrev: false, slideToClickedSlide: true };
  const label = `tap moves forward with offsets ${params.slidesOffsetBefore}/${params.slidesOffsetAfter}`;
  await checkOffset(label, params, (swiper) => {
    swiper.slideTo(index, 0);
    const target = swiper.slides[0];
    assert.equal(swiper.translate + translation(target), x);
    const events = [];
    swiper.on('slideNextTransitionStart', () => events.push('next'));
    tap(target, x + 6);
    assert.deepEqual(events, ['next']);
    if (params.speed) endTransition(swiper);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, target.textContent);
  });
}

await checkOffset(
  'a wider offset reveals the next slide at the same snap',
  { slidesOffsetAfter: 12 },
  (swiper) => {
    advance(swiper, 3);
    const snap = swiper.translate;
    resize(swiper, 387, { slidesOffsetAfter: 24 });
    assert.equal(swiper.translate, snap);
    assertOffsetView(swiper);
  },
);

for (const dir of ['ltr', 'rtl']) {
  const params = { dir, watchSlidesProgress: true };
  await checkOffset(`${dir}: visibleSlides follows loop reorders`, params, (swiper) => {
    advance(swiper, 3);
    assert.equal(translations.get(swiper.slides[0])[dir === 'rtl' ? 'right' : 'left'], '2034px');
    swiper.updateSlidesOffset();
    swiper.updateProgress();
    assertVisible(swiper, 3, 4, 5);

    swiper.slideNext();
    assert.equal(swiper.realIndex, 4);
    assertVisible(swiper, 4, 5, 6);

    swiper.loopFix({ direction: 'next', slideTo: false });
    assertVisible(swiper, 1, 5, 6);
  });
}

await checkOffset('tap the next slide in the offset', { slideToClickedSlide: true }, (swiper) => {
  advance(swiper, 3);
  tap(swiper.el.querySelector('.swiper-slide-next'), 369);
  assert.equal(swiper.realIndex, 4);
  assertOffsetView(swiper);
});

for (const [steps, speed, before, after] of [
  [3, 0, [3, 4, 5], [3, 4, 5]],
  [5, 0, [1, 5, 6], [5, 6]],
  [5, 300, [1, 5, 6], [5, 6]],
]) {
  await checkOffset(
    `loopDestroy after ${steps} moves at ${speed}ms`,
    {
      ...lockDuringTransition,
      watchSlidesProgress: true,
    },
    (swiper) => {
      advance(swiper, steps - 1);
      swiper.slideNext(speed);
      assertVisible(swiper, ...before);
      swiper.loopDestroy();
      if (speed) endTransition(swiper);
      assertVisible(swiper, ...after);
    },
  );
}

await checkOffset('destroy preserves author styles', {}, (swiper) => {
  const first = swiper.slides.find((slide) => slide.textContent === 'Slide 1');
  first.style.translate = '0px 3px';
  advance(swiper, 5);
  assert.equal(translation(first), 2034);
  assert.equal(first.style.translate, '0px 3px');
  swiper.destroy(false, false);
  assert.equal(translation(first), 0);
  assert.equal(first.style.translate, '0px 3px');
});

await checkOffset('Controller jumps show both neighbors immediately', {}, (swiper) => {
  const target = mountOffsetLoop();
  swiper.controller.control = target;
  swiper.slideTo(0);
  swiper.slideTo(5);
  assert.equal(target.activeIndex, 5);
  assert.equal(target.realIndex, swiper.realIndex);
  assertOffsetView(target);
  target.el.remove();
  target.destroy();
});

await checkOffset('a jump waits for the starting slide to leave the view', {}, async (swiper) => {
  swiper.slideTo(0, 0);
  const first = swiper.slides[0];
  let current = swiper.translate;
  swiper.getTranslate = () => current;
  swiper.wrapperEl.getAnimations = () => [
    { transitionProperty: 'transform', playState: 'running' },
  ];
  swiper.slideTo(5, 300);
  await nextFrame();
  assert.equal(translation(first), 0);
  current = -350;
  await nextFrame();
  assert.equal(translation(first), 2034);
  endTransition(swiper);
  assertOffsetView(swiper);
  current = swiper.translate;
  swiper.slideTo(0, 300);
  await nextFrame();
  assert.equal(translation(first), 2034);
  current += 30;
  await nextFrame();
  assert.equal(translation(first), 0);
  endTransition(swiper);
});

for (const runCallbacks of [true, false]) {
  await checkOffset(`translateTo at the last snap, callbacks=${runCallbacks}`, {}, (swiper) => {
    swiper.slideTo(0);
    swiper.translateTo(swiper.maxTranslate(), 300, runCallbacks);
    endTransition(swiper);
    swiper.updateActiveIndex();
    assertOffsetView(swiper);
  });
}

for (const method of ['slideNext', 'slidePrev']) {
  await checkOffset(`3 slides: ${method} keeps neighbors at start`, { count: 3 }, (swiper) => {
    const index = swiper.realIndex;
    assert.equal(swiper[method](300), true);
    assert.equal(swiper.animating, true);
    const current = swiper.slides.findIndex((slide) => slide.textContent === 'Slide 1');
    assertOffsetView(swiper, 24 - current * 339, index);
    endTransition(swiper);
    assert.equal(swiper.realIndex, method === 'slideNext' ? 1 : 2);
    assertOffsetView(swiper);
  });
}

console.log(`\nTests: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
