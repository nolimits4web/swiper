// Real-DOM regression test for https://github.com/nolimits4web/swiper/issues/7863
//
// With `autoHeight: true` and content sized in viewport units (dvh), the mobile URL bar
// showing/hiding changes the viewport height and reflows the slide, but Swiper did not
// re-measure: the wrapper kept its old px height and the last line of the slide was cut off.
//
// Root cause (src/core/modules/resize/resize.ts): with the default `resizeObserver: true`
// the only size signal is the ResizeObserver on `swiper.el`. In autoHeight mode
// updateAutoHeight() pins `.swiper-wrapper` to a px height, so the container's box does not
// change when only the slide content reflows — the observer never fires, and nothing calls
// updateAutoHeight() again. (With `resizeObserver: false` the window `resize` listener
// already covers it: resize -> onResize -> slideTo -> updateAutoHeight.)
//
// Fix: in the ResizeObserver path, a window `resize` whose `innerHeight` changed also calls
// `updateAutoHeight()`. Real container resizes stay the observer's job, so no `resize` is
// emitted and onResize() is not run twice.
//
// happy-dom never runs layout, so the slide's `offsetHeight` and the window's `innerHeight`
// are stubbed and the window `resize` event dispatched by hand — the DOM path a dvh reflow
// takes in a browser. happy-dom's ResizeObserver is a no-op stub, which is what the default
// `resizeObserver: true` path needs: the observer stays silent while only the content changes.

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

// happy-dom has a ResizeObserver, but it is a no-op stub that never reports anything. That is
// exactly the bug's setting (the container's box does not change), so the default
// `resizeObserver: true` path must run with it — no fake needed. Kept here as an explicit
// stub so the test also works should happy-dom ever drop or implement it for real.
if (typeof win.ResizeObserver !== 'function') {
  win.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const doc = win.document;

const { default: Swiper } = await import(dist('swiper.mjs'));

let failed = 0;
let passed = 0;
async function check(label, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${label}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL  ${label}`);
    console.log(`        ${err.message}`);
  }
}

console.log('\nSwiper autoHeight viewport re-measure test (happy-dom)\n');

// Mount a swiper and stub what happy-dom has no layout for: the active slide's height (what
// dvh-sized content reports after the viewport changed) and the window's innerHeight.
// `resize` events the browser fires when the URL bar shows/hides are dispatched by hand.
function mountAutoHeight({ autoHeight = true, viewport = 768 } = {}) {
  const host = doc.createElement('div');
  host.innerHTML = `
    <div class="swiper">
      <div class="swiper-wrapper">
        <div class="swiper-slide">1</div>
        <div class="swiper-slide">2</div>
      </div>
    </div>`;
  doc.body.appendChild(host);
  let slideHeight = 111;
  Object.defineProperty(host.querySelector('.swiper-slide'), 'offsetHeight', {
    configurable: true,
    get: () => slideHeight,
  });
  Object.defineProperty(win, 'innerHeight', {
    configurable: true,
    get: () => viewport,
  });
  const swiper = new Swiper(host.querySelector('.swiper'), {
    autoHeight,
    width: 300,
    height: 300,
    speed: 0,
  });
  return {
    swiper,
    host,
    // the URL bar hiding grows the viewport, and the dvh-sized content with it
    viewportGrows() {
      viewport = 500;
      slideHeight = 200;
      win.dispatchEvent(new win.Event('resize'));
    },
  };
}

// The regression: a viewport-height change must re-measure the wrapper, even though the
// container's own box (what the ResizeObserver watches) never changed.
await check('autoHeight re-measures the wrapper when the viewport height changes', async () => {
  const { swiper, host, viewportGrows } = mountAutoHeight();
  try {
    assert.equal(swiper.params.resizeObserver, true, 'the default resizeObserver path must run');
    assert.equal(
      swiper.wrapperEl.style.height,
      '111px',
      'the wrapper must start at the slide height',
    );
    viewportGrows();
    assert.equal(
      swiper.wrapperEl.style.height,
      '200px',
      'a viewport resize must update the wrapper to the slide height',
    );
  } finally {
    swiper.destroy(true, false);
    host.remove();
  }
});

// A resize that did not change the viewport height (e.g. a devtools side panel) must not
// re-measure — the ResizeObserver handles the container's own resizes.
await check('autoHeight ignores a window resize that keeps the viewport height', async () => {
  const { swiper, host } = mountAutoHeight();
  try {
    let resizes = 0;
    swiper.on('resize', () => (resizes += 1));
    win.dispatchEvent(new win.Event('resize'));
    assert.equal(
      swiper.wrapperEl.style.height,
      '111px',
      'an unchanged innerHeight must not re-measure',
    );
    assert.equal(resizes, 0, 'no resize event may be emitted by the viewport watcher');
  } finally {
    swiper.destroy(true, false);
    host.remove();
  }
});

// Negative guard: without autoHeight the wrapper is sized by CSS, so a viewport change must
// leave it alone — the listener must not add a height where none was set.
await check('without autoHeight a viewport resize leaves the wrapper alone', async () => {
  const { swiper, host, viewportGrows } = mountAutoHeight({ autoHeight: false });
  try {
    assert.equal(swiper.wrapperEl.style.height, '', 'the wrapper must not be pinned to a height');
    viewportGrows();
    assert.equal(
      swiper.wrapperEl.style.height,
      '',
      'a viewport resize must not size the wrapper when autoHeight is off',
    );
  } finally {
    swiper.destroy(true, false);
    host.remove();
  }
});

// destroy() removes the listener: a later viewport change must do nothing and throw nothing.
// deleteInstance=true wipes the instance's properties (wrapperEl included), so the wrapper is
// captured first and cleanStyles=true is what must have cleared its height.
await check('a viewport resize after destroy() does nothing and throws nothing', async () => {
  const { swiper, host, viewportGrows } = mountAutoHeight();
  const { wrapperEl } = swiper;
  assert.equal(wrapperEl.style.height, '111px', 'the wrapper must be pinned before destroy');
  swiper.destroy(true, true);
  host.remove();
  viewportGrows();
  assert.equal(
    wrapperEl.style.height,
    '',
    'the destroyed wrapper must stay unpinned (and the call must not throw)',
  );
});

// `resizeObserver: false` keeps its own window listener, whose resize -> onResize ->
// slideTo -> updateAutoHeight path already re-measures; the fix must not double it up.
// onResize() bails out when the container reports offsetWidth 0, so it is stubbed to the
// container's width — happy-dom runs no layout and would report 0.
await check('resizeObserver: false still re-measures through onResize', async () => {
  const host = doc.createElement('div');
  host.innerHTML = `
    <div class="swiper">
      <div class="swiper-wrapper">
        <div class="swiper-slide">1</div>
        <div class="swiper-slide">2</div>
      </div>
    </div>`;
  doc.body.appendChild(host);
  const el = host.querySelector('.swiper');
  Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => 300 });
  let slideHeight = 111;
  let viewport = 768;
  Object.defineProperty(host.querySelector('.swiper-slide'), 'offsetHeight', {
    configurable: true,
    get: () => slideHeight,
  });
  Object.defineProperty(win, 'innerHeight', { configurable: true, get: () => viewport });
  const swiper = new Swiper(el, {
    autoHeight: true,
    resizeObserver: false,
    width: 300,
    height: 300,
    speed: 0,
  });
  try {
    let resizes = 0;
    swiper.on('resize', () => (resizes += 1));
    assert.equal(swiper.wrapperEl.style.height, '111px');
    slideHeight = 200;
    viewport = 500;
    win.dispatchEvent(new win.Event('resize'));
    assert.equal(resizes, 1, 'the window listener must emit exactly one resize');
    assert.equal(swiper.wrapperEl.style.height, '200px');
  } finally {
    swiper.destroy(true, false);
    host.remove();
  }
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed === 0 ? 0 : 1);
