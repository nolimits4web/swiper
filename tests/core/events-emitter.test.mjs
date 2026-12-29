import assert from 'node:assert/strict';
import test from 'node:test';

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

function createSwiper() {
  const el = document.createElement('div');
  el.className = 'swiper';
  el.innerHTML =
    '<div class="swiper-wrapper"><div class="swiper-slide">1</div><div class="swiper-slide">2</div></div>';
  document.body.appendChild(el);
  return new Swiper(el, { width: 300, height: 200, speed: 0, resizeObserver: false });
}

test('once() followed by on() on the same event does not skip the next listener', () => {
  const swiper = createSwiper();
  try {
    const calls = [];
    swiper.once('slideChange', () => calls.push('once'));
    swiper.on('slideChange', () => calls.push('on'));

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['once', 'on']);

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['once', 'on', 'on']);
  } finally {
    swiper.destroy();
  }
});

test('multiple once() listeners on the same event all fire once without skipping', () => {
  const swiper = createSwiper();
  try {
    const calls = [];
    swiper.once('slideChange', () => calls.push('first'));
    swiper.once('slideChange', () => calls.push('second'));
    swiper.once('slideChange', () => calls.push('third'));

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['first', 'second', 'third']);

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['first', 'second', 'third']);
  } finally {
    swiper.destroy();
  }
});

test('listener calling off() on itself during emit() does not skip the next listener', () => {
  const swiper = createSwiper();
  try {
    const calls = [];
    const selfRemoving = () => {
      calls.push('self');
      swiper.off('slideChange', selfRemoving);
    };
    swiper.on('slideChange', selfRemoving);
    swiper.on('slideChange', () => calls.push('next'));

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['self', 'next']);

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['self', 'next', 'next']);
  } finally {
    swiper.destroy();
  }
});

test('onAny() calling offAny() on itself during emit() does not skip the next onAny() listener', () => {
  const swiper = createSwiper();
  try {
    const calls = [];
    const selfRemovingAny = (eventName) => {
      if (eventName !== 'slideChange') return;
      calls.push('any1');
      swiper.offAny(selfRemovingAny);
    };
    swiper.onAny(selfRemovingAny);
    swiper.onAny((eventName) => {
      if (eventName === 'slideChange') calls.push('any2');
    });

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['any1', 'any2']);

    swiper.emit('slideChange');
    assert.deepEqual(calls, ['any1', 'any2', 'any2']);
  } finally {
    swiper.destroy();
  }
});

test('off() removes all adjacent duplicate registrations of the same handler', () => {
  const swiper = createSwiper();
  try {
    let count = 0;
    const handler = () => {
      count += 1;
    };
    swiper.on('slideChange', handler);
    swiper.on('slideChange', handler);
    swiper.off('slideChange', handler);

    swiper.emit('slideChange');
    assert.equal(count, 0);
  } finally {
    swiper.destroy();
  }
});

test('once() with space-separated events still fires only once without skipping other listeners', () => {
  const swiper = createSwiper();
  try {
    const calls = [];
    swiper.once('slideChange transitionEnd', () => calls.push('once'));
    swiper.on('slideChange', () => calls.push('after-slideChange'));
    swiper.on('transitionEnd', () => calls.push('after-transitionEnd'));

    swiper.emit('slideChange transitionEnd');
    assert.deepEqual(calls, ['once', 'after-slideChange', 'after-transitionEnd']);
  } finally {
    swiper.destroy();
  }
});
