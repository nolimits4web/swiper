// Regression test for hashNavigation.replaceState on a slide without data-hash.
//
// The URL was built as `#${hash}` from the slide's data-hash attribute, so a slide without one
// replaced the URL with "#null" instead of clearing the hash as the location.hash path does.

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

function createSwiper(hashes, hashNavigation) {
  const el = document.createElement('div');
  el.className = 'swiper';
  const wrapper = document.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (const hash of hashes) {
    const slide = document.createElement('div');
    slide.className = 'swiper-slide';
    if (hash !== null) slide.setAttribute('data-hash', hash);
    wrapper.append(slide);
  }
  el.append(wrapper);
  document.body.append(el);
  Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 300 });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => 200 });
  swiper = new Swiper(el, { speed: 0, resizeObserver: false, hashNavigation });
  return swiper;
}

afterEach(() => {
  swiper.destroy();
  document.body.replaceChildren();
  win.history.replaceState(null, '', 'http://localhost/');
});

for (const replaceState of [false, true]) {
  test(`hashNavigation with replaceState: ${replaceState} sets the hash of the active slide`, () => {
    createSwiper(['first', 'second', null], { replaceState });
    swiper.slideTo(1);
    assert.equal(win.location.hash, '#second');
  });

  test(`hashNavigation with replaceState: ${replaceState} clears the hash on a slide without data-hash`, () => {
    createSwiper(['first', 'second', null], { replaceState });
    swiper.slideTo(1);
    swiper.slideTo(2);
    assert.equal(win.location.hash, '');
    assert.equal(win.location.href.includes('null'), false);
  });
}
