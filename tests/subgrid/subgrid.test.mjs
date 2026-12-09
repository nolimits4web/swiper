import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { Window } from 'happy-dom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', '..', 'dist');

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
    /* read-only global */
  }
}
globalThis.window = win;

if (!('part' in win.Element.prototype)) {
  Object.defineProperty(win.Element.prototype, 'part', {
    configurable: true,
    get() {
      const el = this;
      return {
        add: (...names) =>
          el.setAttribute('part', `${el.getAttribute('part') || ''} ${names.join(' ')}`.trim()),
      };
    },
  });
}

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');
const { register } = await import('../../dist/swiper-element-bundle.mjs');
register();

function createSlider({ slideCount = 6, width = 640, height = 400 } = {}) {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"><div>Title</div><div>Body</div></div>'.repeat(slideCount)}</div>`;
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => height });
  document.body.append(el);
  return el;
}

test('adds swiper-subgrid class when enabled and cleans up on destroy', () => {
  const defaultEl = createSlider();
  const defaultSwiper = new Swiper(defaultEl, { resizeObserver: false });
  assert.equal(defaultSwiper.params.subgrid, false);
  assert.equal(defaultEl.classList.contains('swiper-subgrid'), false);
  defaultSwiper.destroy();
  defaultEl.remove();

  const el = createSlider();
  const swiper = new Swiper(el, { subgrid: true, resizeObserver: false });
  assert.equal(swiper.params.subgrid, true);
  assert.equal(el.classList.contains('swiper-subgrid'), true);

  swiper.destroy();
  assert.equal(el.classList.contains('swiper-subgrid'), false);
  el.remove();
});

const normalizeZeros = (arr) => arr.map((n) => (Object.is(n, -0) ? 0 : n));

test('computes slide sizes and margins for horizontal and vertical subgrid sliders', () => {
  const el = createSlider({ slideCount: 6, width: 640, height: 430 });
  const swiper = new Swiper(el, {
    subgrid: true,
    slidesPerView: 3,
    spaceBetween: 20,
    resizeObserver: false,
  });

  assert.equal(swiper.slidesSizesGrid[0], 200);
  assert.equal(swiper.slides[0].style.width, '200px');
  assert.equal(swiper.slides[0].style.marginRight, '20px');
  assert.deepEqual(normalizeZeros(swiper.slidesGrid), [0, 220, 440, 660, 880, 1100]);

  swiper.changeDirection('vertical');
  assert.equal(el.classList.contains('swiper-subgrid'), true);
  assert.equal(el.classList.contains('swiper-vertical'), true);
  assert.equal(swiper.slides[0].style.width, '');
  assert.equal(swiper.slides[0].style.height, '130px');

  swiper.destroy();
  el.remove();
});

test('respects CSS column-gap / row-gap when spaceBetween is 0 without doubling margins', () => {
  const el = createSlider({ slideCount: 6, width: 640, height: 410 });
  const wrapperEl = el.querySelector('.swiper-wrapper');
  wrapperEl.style.display = 'grid';
  wrapperEl.style.columnGap = '20px';

  const swiper = new Swiper(el, {
    subgrid: true,
    slidesPerView: 3,
    spaceBetween: 0,
    setWrapperSize: true,
    resizeObserver: false,
  });

  assert.equal(swiper.slidesSizesGrid[0], 200);
  assert.equal(swiper.slides[0].style.marginRight, '');
  assert.deepEqual(normalizeZeros(swiper.slidesGrid), [0, 220, 440, 660, 880, 1100]);
  assert.equal(wrapperEl.style.width, '1300px');

  swiper.destroy();
  el.remove();

  const vEl = createSlider({ slideCount: 4, width: 640, height: 410 });
  const vWrapperEl = vEl.querySelector('.swiper-wrapper');
  vWrapperEl.style.display = 'grid';
  vWrapperEl.style.rowGap = '10px';

  const vSwiper = new Swiper(vEl, {
    subgrid: true,
    direction: 'vertical',
    slidesPerView: 2,
    spaceBetween: 0,
    resizeObserver: false,
  });

  assert.equal(vSwiper.slidesSizesGrid[0], 200);
  assert.equal(vSwiper.slides[0].style.marginBottom, '');
  assert.deepEqual(normalizeZeros(vSwiper.slidesGrid), [0, 210, 420, 630]);

  vSwiper.destroy();
  vEl.remove();
});

test('toggles swiper-subgrid class via update() and breakpoints', () => {
  let width = 500;
  Object.defineProperty(win, 'innerWidth', { configurable: true, get: () => width });
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(4)}</div>`;
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 300 });
  document.body.append(el);

  const swiper = new Swiper(el, {
    subgrid: false,
    resizeObserver: false,
    breakpoints: {
      768: {
        subgrid: true,
        slidesPerView: 2,
      },
    },
  });

  assert.equal(el.classList.contains('swiper-subgrid'), false);

  swiper.params.subgrid = true;
  swiper.update();
  assert.equal(el.classList.contains('swiper-subgrid'), true);

  swiper.params.subgrid = false;
  swiper.update();
  assert.equal(el.classList.contains('swiper-subgrid'), false);

  width = 800;
  swiper.update();
  assert.equal(el.classList.contains('swiper-subgrid'), true);

  swiper.destroy();
  el.remove();
});

test('works with loop mode enabled', () => {
  const el = createSlider({ slideCount: 6, width: 600, height: 300 });
  const swiper = new Swiper(el, {
    subgrid: true,
    loop: true,
    slidesPerView: 2,
    resizeObserver: false,
  });

  assert.equal(el.classList.contains('swiper-subgrid'), true);
  swiper.slideNext(0);
  assert.equal(swiper.realIndex, 1);
  swiper.slidePrev(0);
  assert.equal(swiper.realIndex, 0);

  swiper.destroy();
  el.remove();
});

test('supports subgrid attribute and reactive updates on <swiper-container>', () => {
  const container = document.createElement('swiper-container');
  container.setAttribute('subgrid', 'true');
  container.setAttribute('slides-per-view', '2');
  for (let i = 0; i < 4; i += 1) {
    const slide = document.createElement('swiper-slide');
    slide.textContent = `Slide ${i + 1}`;
    container.appendChild(slide);
  }
  document.body.appendChild(container);

  const innerSwiperEl = container.shadowRoot.querySelector('.swiper');
  assert.equal(innerSwiperEl.classList.contains('swiper-subgrid'), true);

  const stylesText = container.shadowRoot.adoptedStyleSheets?.length
    ? [...container.shadowRoot.adoptedStyleSheets[0].cssRules].map((r) => r.cssText).join('\n')
    : (container.shadowRoot.querySelector('style')?.textContent ?? '');
  assert.match(stylesText, /\.swiper-subgrid/);
  assert.match(stylesText, /subgrid/);

  container.subgrid = false;
  assert.equal(innerSwiperEl.classList.contains('swiper-subgrid'), false);

  container.remove();
});
