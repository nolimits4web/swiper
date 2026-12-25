// Vertical slider with autoHeight (#4599): the container is as tall as the slides in view, so the
// slides keep their own heights and the snap grid must not depend on the height of the container.
//
// happy-dom has no layout, so the heights and offsets come from the height that a CSS rule gives each
// slide, and the container is as tall as its wrapper unless the test gives it a height of its own.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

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

let swiper;

// The height of the content of a slide
function setHeight(slide, height) {
  slide.id = `slide-${[...slide.parentElement.children].indexOf(slide)}`;
  const style = document.createElement('style');
  style.textContent = `#${slide.id} { height: ${height}px; box-sizing: border-box; }`;
  document.head.append(style);
}

function createSwiper(heights, params, containerHeight) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const wrapper = document.createElement('div');
  wrapper.className = 'swiper-wrapper';
  el.append(wrapper);
  for (const height of heights) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    Object.defineProperty(slide, 'offsetHeight', {
      get: () => parseFloat(win.getComputedStyle(slide).height),
    });
    Object.defineProperty(slide, 'offsetTop', {
      get: () => {
        const prev = slide.previousElementSibling;
        if (!prev) return 0;
        return prev.offsetTop + prev.offsetHeight + (parseFloat(prev.style.marginBottom) || 0);
      },
    });
    wrapper.append(slide);
    setHeight(slide, height);
  }
  document.body.append(el);

  const wrapperHeight = () => {
    const last = wrapper.lastElementChild;
    const height = wrapper.style.height
      ? parseFloat(wrapper.style.height)
      : last.offsetTop + last.offsetHeight;
    return Math.max(height, parseFloat(wrapper.style.minHeight) || 0);
  };
  Object.defineProperty(el, 'clientWidth', { get: () => 300 });
  Object.defineProperty(el, 'clientHeight', { get: () => containerHeight ?? wrapperHeight() });

  swiper = new Swiper(el, {
    direction: 'vertical',
    autoHeight: true,
    speed: 0,
    resizeObserver: false,
    ...params,
  });
  return swiper;
}

// The active slide and the height of the wrapper, from the first slide to the last
function walk() {
  const steps = [];
  for (let i = 0; i < swiper.slides.length; i += 1) {
    // What the ResizeObserver does after each change of the height
    swiper.update();
    steps.push([swiper.activeIndex, swiper.wrapperEl.style.height]);
    if (swiper.isEnd) break;
    swiper.slideNext();
  }
  return steps;
}

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
  document.head.replaceChildren();
});

for (const slidesPerView of [1, 'auto']) {
  test(`slidesPerView ${slidesPerView}: every slide gets its own height`, () => {
    createSwiper([100, 300, 150, 80], { slidesPerView });
    assert.deepEqual(walk(), [
      [0, '100px'],
      [1, '300px'],
      [2, '150px'],
      [3, '80px'],
    ]);
    assert.equal(swiper.snapGrid.join(), '0,100,400,550');
  });
}

test('slidesPerView 2: the height is that of both slides and the space between', () => {
  createSwiper([100, 300, 150, 80], { slidesPerView: 2, spaceBetween: 10 });
  assert.deepEqual(walk(), [
    [0, '410px'],
    [1, '460px'],
    [2, '240px'],
  ]);
  assert.equal(swiper.snapGrid.join(), '0,110,420');
});

test('swiper.size is the height of the container, not of all slides', () => {
  createSwiper([100, 300, 150, 80], { watchSlidesProgress: true });
  assert.equal(swiper.size, 100);
  assert.deepEqual(swiper.visibleSlidesIndexes, [0]);
  swiper.slideNext();
  assert.equal(swiper.size, 300);
  assert.deepEqual(swiper.visibleSlidesIndexes, [1]);
});

test('a container with a height of its own keeps slides of that height', () => {
  createSwiper([100, 300, 150, 80], {}, 200);
  assert.deepEqual(
    swiper.slides.map((slide) => slide.style.height),
    ['200px', '200px', '200px', '200px'],
  );
  assert.equal(swiper.snapGrid.join(), '0,200,400,600');
});

for (const slidesPerView of [1, 'auto']) {
  test(`slidesPerView ${slidesPerView}: stays on the first slide while images load`, () => {
    createSwiper([0, 0, 0], { slidesPerView });
    for (const [index, height] of [
      [2, 90],
      [1, 260],
      [0, 120],
    ]) {
      setHeight(swiper.slides[index], height);
      swiper.update();
      assert.equal(swiper.activeIndex, 0);
    }
    assert.equal(swiper.wrapperEl.style.height, '120px');
    assert.equal(swiper.snapGrid.join(), '0,120,380');
  });
}

for (const slidesPerView of [1, 'auto']) {
  test(`slidesPerView ${slidesPerView}: a resize stays on a slide that is still empty`, () => {
    createSwiper([120, 260, 0, 0], { slidesPerView });
    swiper.slideTo(2);
    swiper.emit('resize');
    assert.equal(swiper.activeIndex, 2);
  });
}

test('slides keep the inline heights they came with', () => {
  createSwiper([10, 10], { slidesPerView: 'auto', direction: 'horizontal' });
  swiper.slides.forEach((slide) => slide.style.setProperty('height', '120px'));
  swiper.params.direction = 'vertical';
  swiper.update();
  assert.deepEqual(
    swiper.slides.map((slide) => slide.style.height),
    ['120px', '120px'],
  );
});

for (const slidesPerView of [1, 'auto']) {
  test(`slidesPerView ${slidesPerView}: loop shows every slide at its own height`, () => {
    const heights = [100, 300, 150, 80, 200, 120];
    createSwiper(heights, { slidesPerView, loop: true });
    for (let i = 1; i <= heights.length * 2; i += 1) {
      swiper.slideNext();
      const realIndex = i % heights.length;
      assert.equal(swiper.realIndex, realIndex);
      assert.equal(swiper.wrapperEl.style.height, `${heights[realIndex]}px`);
      assert.equal(swiper.translate, -swiper.slides[swiper.activeIndex].offsetTop);
    }
  });
}
