// Regression for https://github.com/nolimits4web/swiper/issues/8129.
import assert from 'node:assert/strict';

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

const { register } = await import('../../dist/swiper-element-bundle.mjs');
const { default: Swiper } = await import('../../dist/swiper.mjs');
const { default: Navigation } = await import('../../dist/modules/navigation.mjs');
const { default: Pagination } = await import('../../dist/modules/pagination.mjs');
const { default: Scrollbar } = await import('../../dist/modules/scrollbar.mjs');
register();

const doc = win.document;

function createElementContainer(attrs = {}) {
  const container = doc.createElement('swiper-container');
  for (const [k, v] of Object.entries(attrs)) {
    container.setAttribute(k, v);
  }
  for (let i = 1; i <= 3; i += 1) {
    const slide = doc.createElement('swiper-slide');
    slide.textContent = `Slide ${i}`;
    container.appendChild(slide);
  }
  doc.body.appendChild(container);
  return container;
}

// 1. Multiple <swiper-container> instances where Angular/framework bindings set
//    navigation/pagination/scrollbar = false after connectedCallback initialized with null els.
{
  const first = createElementContainer({
    navigation: 'true',
    pagination: 'true',
    scrollbar: 'true',
  });
  const second = createElementContainer();

  assert.doesNotThrow(() => {
    second.navigation = false;
    second.pagination = false;
    second.scrollbar = false;
  });

  // Deactivating built-in shadow controls on `first` removes its own shadow controls cleanly.
  assert.ok(first.shadowRoot.querySelector('.swiper-button-next'));
  assert.ok(first.shadowRoot.querySelector('.swiper-pagination'));
  assert.ok(first.shadowRoot.querySelector('.swiper-scrollbar'));

  assert.doesNotThrow(() => {
    first.navigation = false;
    first.pagination = false;
    first.scrollbar = false;
  });
  assert.equal(first.shadowRoot.querySelector('.swiper-button-next'), null);
  assert.equal(first.shadowRoot.querySelector('.swiper-button-prev'), null);
  assert.equal(first.shadowRoot.querySelector('.swiper-pagination'), null);
  assert.equal(first.shadowRoot.querySelector('.swiper-scrollbar'), null);

  first.remove();
  second.remove();
}

// 2. Multiple Swipers on the same page where selector resolution yields an array of elements
//    (or an empty array for a missing selector) on `swiper.navigation` / `swiper.pagination`.
//    Deactivating must not throw TypeError (`remove is not a function`) and must not remove
//    external DOM elements owned by sibling Swipers or host markup.
{
  const host = doc.createElement('div');
  host.innerHTML = `
    <div class="swiper core-one">
      <div class="swiper-wrapper">
        <div class="swiper-slide">A</div>
        <div class="swiper-slide">B</div>
      </div>
    </div>
    <button class="shared-prev">Prev 1</button>
    <button class="shared-next">Next 1</button>
    <div class="shared-pagination"></div>
    <button class="shared-prev">Prev 2</button>
    <button class="shared-next">Next 2</button>
    <div class="shared-pagination"></div>
    <div class="external-scrollbar"></div>
  `;
  doc.body.appendChild(host);

  const coreSwiper = new Swiper(host.querySelector('.core-one'), {
    modules: [Navigation, Pagination, Scrollbar],
    navigation: { prevEl: '.shared-prev', nextEl: '.shared-next' },
    pagination: { el: '.shared-pagination' },
    scrollbar: { el: '.external-scrollbar' },
  });

  const elem = createElementContainer({
    'navigation-prev-el': '.shared-prev',
    'navigation-next-el': '.shared-next',
    'pagination-el': '.shared-pagination',
    'scrollbar-el': '.external-scrollbar',
  });

  assert.ok(Array.isArray(elem.swiper.navigation.nextEl), 'multi-match nextEl is an array');
  assert.ok(Array.isArray(elem.swiper.pagination.el), 'multi-match pagination.el is an array');

  assert.doesNotThrow(() => {
    elem.navigation = false;
    elem.pagination = false;
    elem.scrollbar = false;
  });

  // External controls belonging to sibling Swipers / page markup must remain in the DOM.
  assert.equal(host.querySelectorAll('.shared-next').length, 2);
  assert.equal(host.querySelectorAll('.shared-prev').length, 2);
  assert.equal(host.querySelectorAll('.shared-pagination').length, 2);
  assert.equal(host.querySelectorAll('.external-scrollbar').length, 1);

  // Also test missing selector (resolves to empty array `[]`).
  const missingElem = createElementContainer({
    'navigation-prev-el': '.does-not-exist-prev',
    'navigation-next-el': '.does-not-exist-next',
  });
  assert.doesNotThrow(() => {
    missingElem.navigation = { enabled: false };
  });

  missingElem.remove();
  elem.remove();
  coreSwiper.destroy(true, true);
  host.remove();
}

console.log(
  '  ok  updateSwiper deactivates navigation/pagination/scrollbar safely across multiple Swipers',
);
