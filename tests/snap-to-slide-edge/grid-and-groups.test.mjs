// snapToSlideEdge compared the number of slides with the index of a snap. With slidesPerGroup > 1
// a snap covers several slides, so nothing was limited and the last slide could be left alone. With
// grid.rows > 1 there were more snaps than columns, and going to the end threw from
// updateActiveIndex().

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
    /* read-only global */
  }
}
globalThis.window = win;

const { default: Swiper } = await import('../../dist/swiper-bundle.mjs');

// Slides are 100px wide: 2.5 of them in 250px
function check(name, slidesLength, params, snapGrid) {
  test(name, () => {
    const el = document.createElement('div');
    el.className = 'swiper';
    el.innerHTML = `<div class="swiper-wrapper">${'<div class="swiper-slide"></div>'.repeat(slidesLength)}</div>`;
    Object.defineProperty(el, 'clientWidth', { configurable: true, get: () => 250 });
    document.body.append(el);
    const swiper = new Swiper(el, {
      slidesPerView: 2.5,
      snapToSlideEdge: true,
      speed: 0,
      resizeObserver: false,
      ...params,
    });
    assert.deepEqual(
      swiper.snapGrid.map((snap) => snap + 0),
      snapGrid,
    );

    // Every snap is reachable in both directions
    const visited = [0];
    while (!swiper.isEnd && visited.length < 20) {
      swiper.slideNext();
      visited.push(-swiper.translate);
    }
    assert.deepEqual(visited, snapGrid);
    while (!swiper.isBeginning && visited.length < 40) {
      swiper.slidePrev();
      visited.push(-swiper.translate + 0);
    }
    assert.equal(visited.at(-1), 0);

    swiper.destroy();
    el.remove();
  });
}

const grid = (fill) => ({ grid: { rows: 2, fill } });

check('without groups', 8, {}, [0, 100, 200, 300, 400, 500, 600]);
check('fewer slides than fit', 2, {}, [0]);
check(
  'slidesPerGroup, the last group is limited',
  9,
  { slidesPerGroup: 2 },
  [0, 200, 400, 600, 700],
);
check('slidesPerGroup, the last group fits', 8, { slidesPerGroup: 2 }, [0, 200, 400, 600]);
check(
  'slidesPerGroupSkip',
  9,
  { slidesPerGroup: 2, slidesPerGroupSkip: 1 },
  [0, 100, 300, 500, 700],
);
check('grid, fill: row', 12, grid('row'), [0, 100, 200, 300, 400]);
check('grid, fill: column', 12, grid('column'), [0, 100, 200, 300, 400]);
check('grid, last column not full', 11, grid('column'), [0, 100, 200, 300, 400]);
check('grid with slidesPerGroup', 14, { ...grid('row'), slidesPerGroup: 2 }, [0, 200, 400, 500]);
