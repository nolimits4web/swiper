// Regression tests for https://github.com/nolimits4web/swiper/issues/8028
// Deeply nested navigation must step through the immediate parent rather than
// skipping intermediate levels to the root when a single drag or fast wheel
// event exceeds the intermediate slider's edge distance.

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

const { default: Swiper } = await import('../../dist/swiper.mjs');
const { default: Mousewheel } = await import('../../dist/modules/mousewheel.mjs');

function makeSwiperEl(id, slides) {
  const el = document.createElement('div');
  el.id = id;
  el.className = 'swiper';
  el.innerHTML = `<div class="swiper-wrapper">${slides
    .map((label) => `<div class="swiper-slide">${label}</div>`)
    .join('')}</div>`;
  return el;
}

function createNestedTree({
  rootSlides = ['1', ''],
  midSlides = ['1.1', ''],
  innerSlides = ['1.1.1'],
} = {}) {
  const rootEl = makeSwiperEl('root', rootSlides);
  const midEl = makeSwiperEl('mid', midSlides);
  const innerEl = makeSwiperEl('inner', innerSlides);
  rootEl.querySelectorAll('.swiper-slide')[1].appendChild(midEl);
  midEl.querySelectorAll('.swiper-slide')[1].appendChild(innerEl);
  document.body.appendChild(rootEl);
  return { rootEl, midEl, innerEl };
}

function dispatchPointer(target, type, x) {
  const ev = new win.PointerEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
    clientX: x,
    clientY: 50,
  });
  Object.defineProperties(ev, { pageX: { value: x }, pageY: { value: 50 } });
  target.dispatchEvent(ev);
}

function dispatchTouch(target, type, x) {
  const touchPoint = { identifier: 1, target, pageX: x, pageY: 50, clientX: x, clientY: 50 };
  const ev = new win.Event(type, { bubbles: true, composed: true, cancelable: true });
  Object.defineProperties(ev, {
    targetTouches: { value: type === 'touchend' ? [] : [touchPoint] },
    changedTouches: { value: [touchPoint] },
    touches: { value: type === 'touchend' ? [] : [touchPoint] },
  });
  target.dispatchEvent(ev);
}

test('continuous pointer drag past nested slide boundary does not skip immediate parent', () => {
  for (const reverseInit of [false, true]) {
    const { rootEl, midEl, innerEl } = createNestedTree();
    const order = reverseInit ? [innerEl, midEl, rootEl] : [rootEl, midEl, innerEl];
    const map = new Map();
    for (const el of order) {
      map.set(
        el,
        new Swiper(el, {
          nested: el !== rootEl,
          initialSlide: el === innerEl ? 0 : 1,
          width: 300,
          height: 300,
          speed: 0,
        }),
      );
    }
    const root = map.get(rootEl);
    const mid = map.get(midEl);
    const inner = map.get(innerEl);

    try {
      const target = innerEl.querySelector('.swiper-slide');

      // Drag right 480px (> 300px slide width): inner is at edge (0), mid moves 1 -> 0,
      // and root must remain at 1 rather than also jumping 1 -> 0 in the same gesture.
      dispatchPointer(target, 'pointerdown', 100);
      dispatchPointer(target, 'pointermove', 110);
      dispatchPointer(target, 'pointermove', 250);
      dispatchPointer(target, 'pointermove', 420);
      dispatchPointer(target, 'pointermove', 580);
      dispatchPointer(target, 'pointerup', 580);

      assert.deepEqual(
        [root.activeIndex, mid.activeIndex, inner.activeIndex],
        [1, 0, 0],
        `backward continuous drag (reverseInit=${reverseInit})`,
      );

      // Next drag right starts at mid's beginning edge, so it hands off to root (1 -> 0).
      dispatchPointer(target, 'pointerdown', 100);
      dispatchPointer(target, 'pointermove', 110);
      dispatchPointer(target, 'pointermove', 260);
      dispatchPointer(target, 'pointerup', 260);

      assert.deepEqual(
        [root.activeIndex, mid.activeIndex, inner.activeIndex],
        [0, 0, 0],
        `subsequent drag hands off to root (reverseInit=${reverseInit})`,
      );

      // Forward continuous drag past mid's end edge must move mid (0 -> 1) without advancing root.
      root.slideTo(0, 0);
      mid.slideTo(0, 0);
      const midTarget = midEl.querySelector('.swiper-slide');
      dispatchPointer(midTarget, 'pointerdown', 600);
      dispatchPointer(midTarget, 'pointermove', 590);
      dispatchPointer(midTarget, 'pointermove', 450);
      dispatchPointer(midTarget, 'pointermove', 280);
      dispatchPointer(midTarget, 'pointermove', 120);
      dispatchPointer(midTarget, 'pointerup', 120);

      assert.deepEqual(
        [root.activeIndex, mid.activeIndex, inner.activeIndex],
        [0, 1, 0],
        `forward continuous drag (reverseInit=${reverseInit})`,
      );
    } finally {
      inner.destroy();
      mid.destroy();
      root.destroy();
      rootEl.remove();
    }
  }
});

test('continuous touch drag past nested slide boundary does not skip immediate parent', () => {
  const { rootEl, midEl, innerEl } = createNestedTree();
  const root = new Swiper(rootEl, { initialSlide: 1, width: 300, height: 300, speed: 0 });
  const mid = new Swiper(midEl, {
    nested: true,
    initialSlide: 1,
    width: 300,
    height: 300,
    speed: 0,
  });
  const inner = new Swiper(innerEl, {
    nested: true,
    initialSlide: 0,
    width: 300,
    height: 300,
    speed: 0,
  });

  try {
    const target = innerEl.querySelector('.swiper-slide');
    const move = (type, x) => {
      dispatchTouch(target, type, x);
      dispatchPointer(
        target,
        type === 'touchstart' ? 'pointerdown' : type === 'touchend' ? 'pointerup' : 'pointermove',
        x,
      );
    };

    move('touchstart', 100);
    move('touchmove', 110);
    move('touchmove', 250);
    move('touchmove', 420);
    move('touchmove', 580);
    move('touchend', 580);

    assert.deepEqual([root.activeIndex, mid.activeIndex, inner.activeIndex], [1, 0, 0]);
  } finally {
    inner.destroy();
    mid.destroy();
    root.destroy();
    rootEl.remove();
  }
});

test('fast mousewheel swipe exceeding child slide width steps to immediate parent instead of root', async () => {
  const { rootEl, midEl, innerEl } = createNestedTree();
  const root = new Swiper(rootEl, {
    modules: [Mousewheel],
    mousewheel: true,
    initialSlide: 1,
    width: 300,
    height: 300,
    speed: 0,
  });
  const mid = new Swiper(midEl, {
    modules: [Mousewheel],
    mousewheel: true,
    nested: true,
    initialSlide: 1,
    width: 300,
    height: 300,
    speed: 0,
  });
  const inner = new Swiper(innerEl, {
    modules: [Mousewheel],
    mousewheel: true,
    nested: true,
    initialSlide: 0,
    width: 300,
    height: 300,
    speed: 0,
  });

  try {
    await new Promise((r) => setTimeout(r, 80));
    const target = innerEl.querySelector('.swiper-slide');

    // Fast swipe back (deltaX = -400 > 300px slide width): inner is single-slide so it bubbles,
    // mid moves 1 -> 0 and must stop propagation so root stays at 1.
    target.dispatchEvent(
      new win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -400, deltaY: 0 }),
    );
    assert.deepEqual([root.activeIndex, mid.activeIndex, inner.activeIndex], [1, 0, 0]);

    // Next scroll back when mid is already at its beginning edge bubbles cleanly to root (1 -> 0).
    await new Promise((r) => setTimeout(r, 80));
    target.dispatchEvent(
      new win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: -100, deltaY: 0 }),
    );
    assert.deepEqual([root.activeIndex, mid.activeIndex, inner.activeIndex], [0, 0, 0]);

    // Fast swipe forward (deltaX = 400) on mid at 0 moves mid 0 -> 1 without moving root 0 -> 1.
    await new Promise((r) => setTimeout(r, 80));
    midEl
      .querySelector('.swiper-slide')
      .dispatchEvent(
        new win.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: 400, deltaY: 0 }),
      );
    assert.deepEqual([root.activeIndex, mid.activeIndex, inner.activeIndex], [0, 1, 0]);
  } finally {
    inner.destroy();
    mid.destroy();
    root.destroy();
    rootEl.remove();
  }
});
