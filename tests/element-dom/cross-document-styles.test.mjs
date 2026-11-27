// Regression test for #8169: a <swiper-container>/<swiper-slide> created in one document and
// inserted into another one must still get its shadow styles.
//
// A framework portal that renders into a same-origin iframe (Angular CDK's DomPortalOutlet,
// a React portal, a window.open popup) builds the element with the HOST document's renderer
// and then appends the root nodes into the iframe's document. Insertion adopts the element and
// its shadow root into that document, and only then fires connectedCallback -> render().
//
// addStyle() used to construct its CSSStyleSheet in the realm of this module, i.e. the host
// document. A constructed stylesheet belongs to the document of the realm that constructed it,
// and every engine rejects assigning it to a shadow root in a different document:
//
//   Chromium  NotAllowedError: Failed to set the 'adoptedStyleSheets' property on 'ShadowRoot':
//             Sharing constructed stylesheets in multiple documents is not allowed
//   Firefox   NotAllowedError: Adopted style sheet's constructor document must match the
//             document or shadow root's node document
//   WebKit    NotAllowedError: Sheet constructor document doesn't match
//
// SwiperSlide.render() therefore threw out of connectedCallback, and SwiperContainer.render()
// threw out of initialize(), so the Swiper instance was never created: the slider was dead,
// not merely unstyled. The fix constructs the sheet from the shadow root's own realm.
//
// happy-dom models the adoption (shadowRoot.ownerDocument becomes the other document) but
// neither runs custom-element reactions across windows nor enforces the same-document rule on
// adoptedStyleSheets, so this test calls initialize() itself and installs the spec's check.
// We assert against the built dist/ (run `build:prod` first).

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

// --- happy-dom setup ---------------------------------------------------------
// Same global wiring as element-dom.test.mjs: the element bundle reaches for
// window/document/customElements/HTMLElement/... as globals, so this window is the module's
// own realm — the "host document" of the scenario above.
const win = new Window({ url: 'http://localhost/' });
const FORCE = new Set(['Event', 'CustomEvent', 'Node', 'Element', 'HTMLElement', 'ShadowRoot']);
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis && key !== 'window' && !FORCE.has(key)) continue;
  try {
    globalThis[key] = win[key];
  } catch {
    /* read-only global (e.g. navigator) — happy-dom's value isn't needed for this test */
  }
}
globalThis.window = win;

const partShim = (W) => {
  if ('part' in W.Element.prototype) return;
  Object.defineProperty(W.Element.prototype, 'part', {
    configurable: true,
    get() {
      const el = this;
      return {
        add: (...names) =>
          el.setAttribute('part', `${el.getAttribute('part') || ''} ${names.join(' ')}`.trim()),
      };
    },
  });
};
partShim(win);

// A second window stands in for the iframe's document: its CSSStyleSheet is a different class,
// which is exactly what makes a sheet "from another document".
const iframeWin = new Window({ url: 'http://localhost/iframe' });
partShim(iframeWin);

// Install the spec's same-document requirement, which happy-dom doesn't implement: a sheet is
// only acceptable if it came from the realm of the shadow root's own document.
const enforceSameDocument = (W) => {
  const descriptor = Object.getOwnPropertyDescriptor(W.ShadowRoot.prototype, 'adoptedStyleSheets');
  Object.defineProperty(W.ShadowRoot.prototype, 'adoptedStyleSheets', {
    ...descriptor,
    set(sheets) {
      for (const sheet of sheets) {
        const view = this.ownerDocument.defaultView;
        if (view && !(sheet instanceof view.CSSStyleSheet)) {
          const err = new Error(
            'Sharing constructed stylesheets in multiple documents is not allowed',
          );
          err.name = 'NotAllowedError';
          throw err;
        }
      }
      descriptor.set.call(this, sheets);
    },
  });
};
enforceSameDocument(win);
enforceSameDocument(iframeWin);

const { register } = await import(dist('swiper-element-bundle.mjs'));
register();

// Build the subtree with the host document, the way a portal's renderer does, then move it into
// the other document and initialize it there.
const portalInto = (targetDoc, { slideCount = 3 } = {}) => {
  const container = win.document.createElement('swiper-container');
  for (let i = 1; i <= slideCount; i += 1) {
    const slide = win.document.createElement('swiper-slide');
    slide.textContent = `Slide ${i}`;
    container.appendChild(slide);
  }
  targetDoc.body.appendChild(container);
  // connectedCallback in the browser; happy-dom doesn't run reactions across windows.
  for (const slide of container.querySelectorAll('swiper-slide')) slide.initialize();
  container.initialize();
  return container;
};

let failed = 0;
let passed = 0;
const check = (label, fn) => {
  let container;
  try {
    container = fn();
    passed += 1;
    console.log(`  ok  ${label}`);
  } catch (err) {
    failed += 1;
    console.log(`  FAIL  ${label}`);
    console.log(`        ${err.message}`);
  } finally {
    if (container && container.remove) container.remove();
  }
};

console.log('\nSwiper web component cross-document styles test (happy-dom)\n');

check('control: in its own document the slide adopts one stylesheet', () => {
  const container = portalInto(win.document);
  const slide = container.querySelector('swiper-slide');
  assert.equal(slide.shadowRoot.ownerDocument, win.document);
  assert.equal(slide.shadowRoot.adoptedStyleSheets.length, 1, 'slide must adopt its stylesheet');
  assert.ok(
    slide.shadowRoot.adoptedStyleSheets[0] instanceof win.CSSStyleSheet,
    'the sheet must come from the shadow root own realm',
  );
  return container;
});

check('slides moved into another document still adopt their stylesheet', () => {
  const container = portalInto(iframeWin.document);
  const slides = [...container.querySelectorAll('swiper-slide')];
  assert.equal(slides.length, 3, 'all slides must still be there');
  for (const slide of slides) {
    assert.equal(
      slide.shadowRoot.ownerDocument,
      iframeWin.document,
      'the shadow root must have been adopted into the other document',
    );
    assert.equal(slide.shadowRoot.adoptedStyleSheets.length, 1, 'slide must adopt its stylesheet');
    assert.ok(
      slide.shadowRoot.adoptedStyleSheets[0] instanceof iframeWin.CSSStyleSheet,
      'the sheet must be constructed in the realm of the document the slide now lives in',
    );
    assert.ok(
      slide.shadowRoot.adoptedStyleSheets[0].cssRules.length > 0,
      'the sheet must actually carry the slide CSS',
    );
  }
  return container;
});

check('the container moved into another document initializes and keeps its styles', () => {
  const container = portalInto(iframeWin.document);
  assert.equal(container.shadowRoot.ownerDocument, iframeWin.document);
  assert.equal(container.shadowRoot.adoptedStyleSheets.length, 1, 'container must adopt its CSS');
  assert.ok(
    container.shadowRoot.adoptedStyleSheets[0] instanceof iframeWin.CSSStyleSheet,
    'the sheet must be constructed in the realm of the document the container now lives in',
  );
  assert.ok(container.swiper, 'the Swiper instance must exist');
  assert.equal(container.swiper.initialized, true, 'render() must not have thrown out of init');
  return container;
});

check('without adoptedStyleSheets it falls back to a <style> of the right document', () => {
  // Older WebKit has constructable stylesheets but no adoptedStyleSheets on a shadow root.
  const descriptor = Object.getOwnPropertyDescriptor(
    iframeWin.ShadowRoot.prototype,
    'adoptedStyleSheets',
  );
  Object.defineProperty(iframeWin.ShadowRoot.prototype, 'adoptedStyleSheets', {
    ...descriptor,
    get: () => undefined,
  });
  try {
    const container = portalInto(iframeWin.document);
    const slide = container.querySelector('swiper-slide');
    const style = slide.shadowRoot.querySelector('style');
    assert.ok(style, 'the fallback <style> must be appended');
    assert.equal(style.ownerDocument, iframeWin.document, 'and created by the other document');
    assert.ok(style.textContent.length > 0, 'with the slide CSS in it');
    container.remove();
  } finally {
    Object.defineProperty(iframeWin.ShadowRoot.prototype, 'adoptedStyleSheets', descriptor);
  }
});

// happy-dom windows share their element classes. In a browser every window has its own ones, and an
// element moved to another window keeps the class of the first window.
const withOwnHTMLElement = (fn) => {
  const { HTMLElement } = iframeWin;
  iframeWin.HTMLElement = class IframeHTMLElement {};
  try {
    return fn();
  } finally {
    iframeWin.HTMLElement = HTMLElement;
  }
};

const pointer = (type, target, x) => {
  const event = new win.PointerEvent(type, {
    bubbles: true,
    composed: true,
    cancelable: true,
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
  });
  Object.defineProperties(event, { pageX: { value: x }, pageY: { value: 50 } });
  target.dispatchEvent(event);
};

// Counts the pointer and touch listeners that are on the document now
const countListeners = (doc) => {
  const listeners = [];
  const { addEventListener, removeEventListener } = doc;
  const isDrag = (type) => type.startsWith('pointer') || type.startsWith('touch');
  doc.addEventListener = function add(type, fn, options) {
    if (isDrag(type)) listeners.push([type, fn]);
    return addEventListener.call(this, type, fn, options);
  };
  doc.removeEventListener = function remove(type, fn, options) {
    const index = listeners.findIndex((item) => item[0] === type && item[1] === fn);
    if (index >= 0) listeners.splice(index, 1);
    return removeEventListener.call(this, type, fn, options);
  };
  return {
    count: () => listeners.length,
    restore: () => Object.assign(doc, { addEventListener, removeEventListener }),
  };
};

check('a moved container is mounted when the other window has its own HTMLElement', () =>
  withOwnHTMLElement(() => {
    const container = portalInto(iframeWin.document);
    assert.equal(container.swiper.initialized, true, 'swiper must initialize');
    assert.equal(container.swiper.slides.length, 3, 'slides must be collected');
    return container;
  }),
);

check('dragging follows the pointer events of the other document', () => {
  const container = portalInto(iframeWin.document);
  const { swiper } = container;
  const moves = [];
  swiper.on('touchMove', (_s, e) => moves.push(e.pageX));
  let ended = 0;
  swiper.on('touchEnd', () => (ended += 1));
  pointer('pointerdown', swiper.el, 300);
  pointer('pointermove', iframeWin.document, 200);
  pointer('pointerup', iframeWin.document, 200);
  assert.deepEqual(moves, [200], 'the move in the other document must reach the slider');
  assert.equal(ended, 1, 'the release in the other document must reach the slider');
  return container;
});

check('moving a live container to another document leaves no listeners in the old one', () => {
  const own = countListeners(win.document);
  const other = countListeners(iframeWin.document);
  try {
    const container = win.document.createElement('swiper-container');
    container.setAttribute('scrollbar', 'true');
    container.setAttribute('scrollbar-draggable', 'true');
    container.append(win.document.createElement('swiper-slide'));
    iframeWin.document.body.append(container);
    container.initialize();
    assert.ok(other.count() > 0, 'listeners must be on the document of the container');
    assert.equal(own.count(), 0, 'and not on the document that created it');

    // The browser calls disconnectedCallback when the container is already in the new document
    win.document.body.append(container);
    container.disconnectedCallback();
    assert.equal(other.count(), 0, 'the old document must have no listeners left');
    return container;
  } finally {
    own.restore();
    other.restore();
  }
});

check('a slider that is mounted but not initialized can be destroyed', () => {
  const container = portalInto(win.document);
  const Swiper = container.swiper.constructor;
  const el = win.document.createElement('div');
  el.innerHTML = '<div class="swiper-wrapper"></div>';
  const swiper = new Swiper({ init: false });
  assert.equal(swiper.mount(el), true, 'swiper must mount');
  swiper.destroy();
  assert.equal(swiper.destroyed, true);
  return container;
});

check('a rendered container gets its styles back after a move to another document', () => {
  const container = portalInto(win.document);
  const elements = [container, ...container.querySelectorAll('swiper-slide')];
  const sizes = elements.map((el) => el.shadowRoot.adoptedStyleSheets[0].cssRules.length);

  iframeWin.document.body.append(container);
  container.disconnectedCallback();
  // The browser removes the sheets on a move, happy-dom keeps them
  for (const el of elements) el.shadowRoot.adoptedStyleSheets = [];
  for (const el of elements) el.connectedCallback();

  elements.forEach((el, i) => {
    const sheets = el.shadowRoot.adoptedStyleSheets;
    assert.equal(sheets.length, 1, `${el.nodeName} must have its stylesheet again`);
    assert.ok(sheets[0] instanceof iframeWin.CSSStyleSheet, 'made in the new window');
    assert.equal(sheets[0].cssRules.length, sizes[i], 'with the same CSS');
  });
  assert.equal(container.swiper.initialized, true, 'swiper must initialize again');
  assert.equal(container.shadowRoot.querySelectorAll('.swiper').length, 1, 'rendered only once');
  return container;
});

console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
