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

// 3. Activating a module again must use the controls it was given, not render the built-in ones
//    next to them.
{
  // happy-dom has no layout, so the size has to be given
  const size = { width: '300', height: '100', speed: '0' };
  const clicksTo = (elem, button) => {
    elem.swiper.slideTo(0, 0);
    button.click();
    return elem.swiper.activeIndex;
  };
  const host = doc.createElement('div');
  host.innerHTML = `
    <button class="own-prev"></button>
    <button class="own-next"></button>
    <div class="own-pagination"></div>
    <div class="own-scrollbar"></div>
  `;
  doc.body.appendChild(host);
  const find = (name) => host.querySelector(`.own-${name}`);
  const assertOwnControls = (elem, label) => {
    assert.equal(clicksTo(elem, find('next')), 1, `${label}: own next button works`);
    assert.equal(find('pagination').children.length, 3, `${label}: own pagination has bullets`);
    assert.equal(elem.swiper.pagination.el, find('pagination'), `${label}: own pagination`);
    assert.equal(elem.swiper.scrollbar.el, find('scrollbar'), `${label}: own scrollbar`);
    const builtIn =
      '.swiper-button-next, .swiper-button-prev, .swiper-pagination, .swiper-scrollbar';
    assert.equal(elem.shadowRoot.querySelector(builtIn), null, `${label}: no built-in controls`);
  };

  // Given as attributes
  const elem = createElementContainer({
    ...size,
    'navigation-prev-el': '.own-prev',
    'navigation-next-el': '.own-next',
    'pagination-el': '.own-pagination',
    'scrollbar-el': '.own-scrollbar',
  });
  assertOwnControls(elem, 'initially');
  for (const round of ['first', 'second']) {
    elem.navigation = false;
    elem.pagination = false;
    elem.scrollbar = false;
    assert.equal(clicksTo(elem, find('next')), 0, 'own next button is disconnected');
    elem.navigation = true;
    elem.pagination = true;
    elem.scrollbar = true;
    assertOwnControls(elem, `activated the ${round} time`);
  }
  elem.remove();

  // Given as props after init, as selectors and as elements
  for (const control of [(name) => `.own-${name}`, find]) {
    const late = createElementContainer(size);
    late.navigation = { prevEl: control('prev'), nextEl: control('next') };
    late.pagination = { el: control('pagination') };
    late.scrollbar = { el: control('scrollbar') };
    assertOwnControls(late, 'set after init');
    late.remove();
  }

  // Only one of the buttons
  const single = createElementContainer({ ...size, 'navigation-next-el': '.own-next' });
  single.navigation = false;
  single.navigation = true;
  assert.equal(clicksTo(single, find('next')), 1);
  assert.equal(single.shadowRoot.querySelector('.swiper-button-prev'), null);
  single.remove();

  // The built-in controls are still rendered when none are given
  const builtIn = createElementContainer({ ...size, navigation: 'true' });
  for (const [value, enabled] of [
    [false, false],
    [true, true],
    [{ enabled: false }, false],
    [{ enabled: true }, true],
  ]) {
    builtIn.navigation = value;
    const buttons = builtIn.shadowRoot.querySelectorAll('.swiper-button-next');
    assert.equal(buttons.length, enabled ? 1 : 0);
    if (enabled) assert.equal(clicksTo(builtIn, buttons[0]), 1);
  }
  builtIn.remove();
  host.remove();
}

console.log(
  '  ok  updateSwiper deactivates navigation/pagination/scrollbar safely across multiple Swipers',
);
console.log('  ok  updateSwiper activates modules again with the controls they were given');
