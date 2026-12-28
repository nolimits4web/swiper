// Real-DOM regression test for https://github.com/nolimits4web/swiper/issues/7995
//
// After adding, removing, or replacing slides in the DOM of an initialized looped Swiper and
// calling swiper.update() (or triggering observerUpdate), loop metadata (`data-swiper-slide-index`)
// was not refreshed. Newly added slides had no `data-swiper-slide-index`, leaving `realIndex`,
// `slideToLoop()`, `progressLoop`, pagination, and a11y `aria-label` out of sync.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { Window } from 'happy-dom';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', '..', 'dist');
const dist = (p) => pathToFileURL(path.join(distDir, p)).href;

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

const { default: Swiper } = await import(dist('swiper-bundle.mjs'));

const doc = win.document;
const nextFrame = () => new Promise((resolve) => win.requestAnimationFrame(resolve));

function createSlide(text) {
  const slide = doc.createElement('div');
  slide.className = 'swiper-slide';
  slide.textContent = text;
  return slide;
}

function mountSwiper({ params = {}, slideCount = 4, withPagination = false } = {}) {
  const el = doc.createElement('div');
  el.className = 'swiper';
  const wrapper = doc.createElement('div');
  wrapper.className = 'swiper-wrapper';
  for (let i = 1; i <= slideCount; i += 1) {
    wrapper.appendChild(createSlide(`Slide ${i}`));
  }
  el.appendChild(wrapper);
  let paginationEl;
  if (withPagination) {
    paginationEl = doc.createElement('div');
    paginationEl.className = 'swiper-pagination';
    el.appendChild(paginationEl);
  }
  doc.body.appendChild(el);
  const swiper = new Swiper(el, {
    width: 300,
    height: 300,
    loop: true,
    speed: 0,
    a11y: { enabled: true },
    ...(withPagination ? { pagination: { el: paginationEl, clickable: true } } : {}),
    ...params,
  });
  return { el, wrapper, swiper, paginationEl };
}

function slidesInLogicalOrder(swiper) {
  const ordered = [];
  for (const slideEl of swiper.slides) {
    const idx = slideEl.getAttribute('data-swiper-slide-index');
    assert.notEqual(idx, null, `slide "${slideEl.textContent}" is missing data-swiper-slide-index`);
    const num = Number(idx);
    assert.ok(
      Number.isInteger(num) && num >= 0 && num < swiper.slides.length,
      `invalid data-swiper-slide-index "${idx}" for ${swiper.slides.length} slides`,
    );
    assert.equal(ordered[num], undefined, `duplicate data-swiper-slide-index "${idx}"`);
    ordered[num] = slideEl;
  }
  return ordered;
}

function assertIndexesAndLabels(swiper, expectedTexts) {
  assert.equal(swiper.slides.length, expectedTexts.length, 'slide count mismatch');
  const ordered = slidesInLogicalOrder(swiper);
  assert.deepEqual(
    ordered.map((el) => el.textContent),
    expectedTexts,
    'logical slide order mismatch',
  );
  ordered.forEach((slideEl, i) => {
    assert.equal(
      slideEl.getAttribute('aria-label'),
      `${i + 1} / ${expectedTexts.length}`,
      `aria-label mismatch for "${slideEl.textContent}"`,
    );
  });
}

let failed = 0;
let passed = 0;
async function check(label, fn) {
  let el;
  let swiper;
  try {
    ({ el, swiper } = await fn());
    passed += 1;
    console.log(`  ok  ${label}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL  ${label}`);
    console.log(`        ${err.message}`);
  } finally {
    if (swiper && !swiper.destroyed) swiper.destroy(true, false);
    if (el && el.remove) el.remove();
  }
}

console.log('\nLooped Swiper update() slide index & a11y regression test (happy-dom, #7995)\n');

await check(
  'appending slides + update() refreshes indexes, aria-labels, realIndex, slideToLoop, pagination',
  async () => {
    const { el, wrapper, swiper, paginationEl } = mountSwiper({
      slideCount: 4,
      withPagination: true,
    });

    wrapper.appendChild(createSlide('Slide 5'));
    wrapper.appendChild(createSlide('Slide 6'));
    swiper.update();

    assertIndexesAndLabels(swiper, [
      'Slide 1',
      'Slide 2',
      'Slide 3',
      'Slide 4',
      'Slide 5',
      'Slide 6',
    ]);
    assert.equal(swiper.realIndex, 0);
    assert.equal(Number.isNaN(swiper.progressLoop), false, 'progressLoop must not be NaN');

    const bullets = [...paginationEl.querySelectorAll('.swiper-pagination-bullet')];
    assert.equal(bullets.length, 6, 'pagination must render 6 bullets');

    // Backward wrap from Slide 1 must land on newly appended Slide 6 (realIndex 5)
    swiper.slidePrev(0);
    assert.equal(swiper.realIndex, 5, 'slidePrev from 0 must wrap to Slide 6 (realIndex 5)');
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 6');

    swiper.slidePrev(0);
    assert.equal(swiper.realIndex, 4, 'second slidePrev must land on Slide 5 (realIndex 4)');
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');

    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 5);
    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 0);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 1');

    // slideToLoop must reach newly added slides and still reach slide 0 accurately
    for (const target of [4, 5, 0, 2, 5]) {
      swiper.slideToLoop(target, 0);
      await nextFrame();
      assert.equal(
        swiper.realIndex,
        target,
        `slideToLoop(${target}) must land on realIndex ${target}`,
      );
      assert.equal(swiper.slides[swiper.activeIndex].textContent, `Slide ${target + 1}`);
    }

    return { el, swiper };
  },
);

await check(
  'appending slides after loop DOM rotation preserves logical order and active slide',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({ slideCount: 4 });

    // Rotate DOM via slidePrev so Slide 4 is moved before Slide 1
    swiper.slidePrev(0);
    assert.equal(swiper.realIndex, 3);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 4');

    wrapper.appendChild(createSlide('Slide 5'));
    wrapper.appendChild(createSlide('Slide 6'));
    swiper.update();

    assertIndexesAndLabels(swiper, [
      'Slide 1',
      'Slide 2',
      'Slide 3',
      'Slide 4',
      'Slide 5',
      'Slide 6',
    ]);
    assert.equal(swiper.realIndex, 3, 'active slide must stay Slide 4 (realIndex 3)');
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 4');

    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 4);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');

    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 5);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 6');

    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 0);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 1');

    return { el, swiper };
  },
);

await check(
  'centeredSlides + slidesPerView > 1: appending slides + update() keeps loop working',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({
      slideCount: 5,
      params: { centeredSlides: true, slidesPerView: 3, width: 600 },
    });

    wrapper.appendChild(createSlide('Slide 6'));
    wrapper.appendChild(createSlide('Slide 7'));
    swiper.update();

    assertIndexesAndLabels(swiper, [
      'Slide 1',
      'Slide 2',
      'Slide 3',
      'Slide 4',
      'Slide 5',
      'Slide 6',
      'Slide 7',
    ]);
    assert.equal(swiper.realIndex, 0);

    for (let i = 1; i <= 7; i += 1) {
      swiper.slideNext(0);
      assert.equal(swiper.realIndex, i % 7);
    }
    swiper.slideToLoop(6, 0);
    await nextFrame();
    assert.equal(swiper.realIndex, 6);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 7');

    return { el, swiper };
  },
);

await check(
  'prepending and mid-inserting slides after rotation + update() updates realIndex and order',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({ slideCount: 4 });

    // Rotate DOM and land on Slide 2 (realIndex 1)
    swiper.slidePrev(0);
    swiper.slideNext(0);
    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 1);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 2');

    // Prepend Slide 0
    wrapper.prepend(createSlide('Slide 0'));
    swiper.update();

    assertIndexesAndLabels(swiper, ['Slide 0', 'Slide 1', 'Slide 2', 'Slide 3', 'Slide 4']);
    assert.equal(swiper.realIndex, 2, 'Slide 2 must stay active with shifted realIndex 2');
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 2');

    // Insert Slide 2.5 immediately before Slide 3
    const slide3 = swiper.slides.find((s) => s.textContent === 'Slide 3');
    wrapper.insertBefore(createSlide('Slide 2.5'), slide3);
    swiper.update();

    assertIndexesAndLabels(swiper, [
      'Slide 0',
      'Slide 1',
      'Slide 2',
      'Slide 2.5',
      'Slide 3',
      'Slide 4',
    ]);
    assert.equal(swiper.realIndex, 2);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 2');

    return { el, swiper };
  },
);

await check(
  'removing slides manually + update() re-compacts indexes and clamps when active slide removed',
  async () => {
    const { el, swiper } = mountSwiper({ slideCount: 4 });

    swiper.slidePrev(0); // Slide 4 (realIndex 3)
    assert.equal(swiper.realIndex, 3);

    // Remove Slide 2 (index 1)
    const slide2 = swiper.slides.find((s) => s.textContent === 'Slide 2');
    slide2.remove();
    swiper.update();

    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 3', 'Slide 4']);
    assert.equal(swiper.realIndex, 2, 'Slide 4 must stay active at compacted realIndex 2');
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 4');

    swiper.slideToLoop(1, 0);
    await nextFrame();
    assert.equal(swiper.realIndex, 1);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 3');

    // Remove currently active Slide 3 (realIndex 1)
    const slide3 = swiper.slides.find((s) => s.textContent === 'Slide 3');
    slide3.remove();
    swiper.update();

    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 4']);
    assert.equal(swiper.realIndex, 1);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 4');

    return { el, swiper };
  },
);

await check(
  'replacing slides with same count + update() refreshes indexes and aria-labels',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({ slideCount: 4 });

    wrapper.replaceChildren(
      createSlide('New 1'),
      createSlide('New 2'),
      createSlide('New 3'),
      createSlide('New 4'),
    );
    swiper.update();

    assertIndexesAndLabels(swiper, ['New 1', 'New 2', 'New 3', 'New 4']);
    assert.equal(swiper.realIndex, 0);

    swiper.slideToLoop(3, 0);
    await nextFrame();
    assert.equal(swiper.realIndex, 3);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'New 4');

    return { el, swiper };
  },
);

await check('initializing empty looped swiper then appending slides + update() works', async () => {
  const { el, wrapper, swiper } = mountSwiper({ slideCount: 0 });
  assert.equal(swiper.slides.length, 0);

  for (let i = 1; i <= 4; i += 1) {
    wrapper.appendChild(createSlide(`Slide ${i}`));
  }
  swiper.update();

  assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4']);
  assert.equal(swiper.realIndex, 0);

  swiper.slidePrev(0);
  assert.equal(swiper.realIndex, 3);
  assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 4');

  return { el, swiper };
});

await check(
  'loopAddBlankSlides + slidesPerGroup: appending real slide clears obsolete blank slide',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({
      slideCount: 3,
      params: { slidesPerView: 2, slidesPerGroup: 2, loopAddBlankSlides: true },
    });
    assert.equal(swiper.slides.length, 4, '3 slides with slidesPerGroup 2 must add 1 blank slide');

    wrapper.appendChild(createSlide('Slide 4'));
    swiper.update();

    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4']);
    assert.equal(
      swiper.slidesEl.querySelectorAll('.swiper-slide-blank').length,
      0,
      'obsolete blank slide must be removed',
    );

    return { el, swiper };
  },
);

await check('observer: true refreshes loop indexes and aria-labels on observerUpdate', async () => {
  const { el, wrapper, swiper } = mountSwiper({
    slideCount: 4,
    params: { observer: true },
  });
  Object.defineProperty(el, 'offsetWidth', { configurable: true, get: () => 300 });

  wrapper.appendChild(createSlide('Slide 5'));
  swiper.emit('observerUpdate');

  assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4', 'Slide 5']);

  swiper.slideToLoop(4, 0);
  await nextFrame();
  assert.equal(swiper.realIndex, 4);
  assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');

  return { el, swiper };
});

await check(
  'calling update() when slides did not change leaves DOM order and active slide intact',
  async () => {
    const { el, swiper } = mountSwiper({ slideCount: 4 });

    swiper.slidePrev(0);
    const domOrderBefore = swiper.slides.map((s) => s.textContent);
    const activeBefore = swiper.activeIndex;
    const realBefore = swiper.realIndex;

    swiper.update();

    assert.deepEqual(
      swiper.slides.map((s) => s.textContent),
      domOrderBefore,
      'unchanged slides must not be unnecessarily reordered',
    );
    assert.equal(swiper.activeIndex, activeBefore);
    assert.equal(swiper.realIndex, realBefore);

    return { el, swiper };
  },
);

await check(
  'slidesPerView > 1 non-centered on last slide + append + update() stays on active slide',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({
      slideCount: 5,
      params: { slidesPerView: 3, width: 600 },
    });

    swiper.slidePrev(0); // Slide 5 (realIndex 4)
    assert.equal(swiper.realIndex, 4);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');

    wrapper.appendChild(createSlide('Slide 6'));
    swiper.update();

    assertIndexesAndLabels(swiper, [
      'Slide 1',
      'Slide 2',
      'Slide 3',
      'Slide 4',
      'Slide 5',
      'Slide 6',
    ]);
    assert.equal(swiper.realIndex, 4, 'active slide must stay Slide 5 (realIndex 4)');
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');

    swiper.slideNext(0);
    assert.equal(swiper.realIndex, 5);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 6');

    return { el, swiper };
  },
);

await check(
  'cloning an existing slide (duplicate data-swiper-slide-index) + update() assigns unique indexes',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({ slideCount: 4 });

    swiper.slidePrev(0); // rotate DOM
    const clone = swiper.slides.find((s) => s.textContent === 'Slide 1').cloneNode(true);
    clone.textContent = 'Slide 1 Copy';
    wrapper.appendChild(clone);
    swiper.update();

    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4', 'Slide 1 Copy']);
    assert.equal(swiper.realIndex, 3);

    swiper.slideToLoop(4, 0);
    await nextFrame();
    assert.equal(swiper.realIndex, 4);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 1 Copy');

    return { el, swiper };
  },
);

await check(
  'watchOverflow: appending slides to locked looped swiper unlocks and enables loop',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({
      slideCount: 3,
      params: { slidesPerView: 3, width: 600, watchOverflow: true },
    });
    assert.equal(swiper.isLocked, true);

    wrapper.appendChild(createSlide('Slide 4'));
    wrapper.appendChild(createSlide('Slide 5'));
    swiper.update();

    assert.equal(swiper.isLocked, false);
    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4', 'Slide 5']);

    swiper.slidePrev(0);
    assert.equal(swiper.realIndex, 4);
    assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');

    return { el, swiper };
  },
);

await check(
  'removing all slides + update() does not throw and recovers when slides are re-added',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({ slideCount: 4 });

    wrapper.replaceChildren();
    assert.doesNotThrow(() => swiper.update());
    assert.equal(swiper.slides.length, 0);

    for (let i = 1; i <= 4; i += 1) {
      wrapper.appendChild(createSlide(`Fresh ${i}`));
    }
    swiper.update();

    assertIndexesAndLabels(swiper, ['Fresh 1', 'Fresh 2', 'Fresh 3', 'Fresh 4']);
    assert.equal(swiper.realIndex, 0);
    swiper.slidePrev(0);
    assert.equal(swiper.realIndex, 3);

    return { el, swiper };
  },
);

await check(
  'grid + loop: appending slides + update() refreshes indexes and navigation',
  async () => {
    const { el, wrapper, swiper } = mountSwiper({
      slideCount: 6,
      params: { slidesPerView: 2, grid: { rows: 2, fill: 'column' }, width: 600, height: 400 },
    });

    wrapper.appendChild(createSlide('Slide 7'));
    wrapper.appendChild(createSlide('Slide 8'));
    swiper.update();

    assertIndexesAndLabels(swiper, [
      'Slide 1',
      'Slide 2',
      'Slide 3',
      'Slide 4',
      'Slide 5',
      'Slide 6',
      'Slide 7',
      'Slide 8',
    ]);

    swiper.slideToLoop(3, 0);
    await nextFrame();
    assert.equal(swiper.realIndex, 3);

    return { el, swiper };
  },
);

await check(
  'appendSlide / removeSlide manipulation APIs keep loop indexes and aria-labels intact',
  async () => {
    const { el, swiper } = mountSwiper({ slideCount: 4 });

    swiper.appendSlide('<div class="swiper-slide">Slide 5</div>');
    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 2', 'Slide 3', 'Slide 4', 'Slide 5']);

    swiper.slideToLoop(4, 0);
    await nextFrame();
    assert.equal(swiper.realIndex, 4);

    swiper.removeSlide(1);
    assertIndexesAndLabels(swiper, ['Slide 1', 'Slide 3', 'Slide 4', 'Slide 5']);

    return { el, swiper };
  },
);

await check('clicking pagination bullet for newly appended slide navigates to it', async () => {
  const { el, wrapper, swiper, paginationEl } = mountSwiper({
    slideCount: 4,
    withPagination: true,
  });

  let realIndexChanges = 0;
  swiper.on('realIndexChange', () => {
    realIndexChanges += 1;
  });

  wrapper.appendChild(createSlide('Slide 5'));
  swiper.update();
  assert.equal(
    realIndexChanges,
    0,
    'appending while staying on Slide 1 must not emit realIndexChange',
  );

  const bullets = [...paginationEl.querySelectorAll('.swiper-pagination-bullet')];
  assert.equal(bullets.length, 5);
  bullets[4].click();
  await nextFrame();
  assert.equal(swiper.realIndex, 4, 'clicking 5th bullet must navigate to Slide 5 (realIndex 4)');
  assert.equal(swiper.slides[swiper.activeIndex].textContent, 'Slide 5');
  assert.ok(
    bullets[4].classList.contains('swiper-pagination-bullet-active'),
    '5th bullet must become active',
  );

  return { el, swiper };
});

console.log(`\nTests: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
