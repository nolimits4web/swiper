// Checks the generated web-types.json (JetBrains Web Types, used by IDEs to complete and
// document <swiper-container> / <swiper-slide> attributes and events). See #7706.
//
// Besides the file shape, every attribute listed for <swiper-container> is fed through the
// element's own attribute parser (getParams from dist/) to prove it maps to a real Swiper
// param: an IDE must not suggest attributes that Swiper Element silently ignores.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '..', '..', 'dist');
const dist = (p) => path.join(distDir, p);

if (!fs.existsSync(distDir)) {
  console.error('dist/ missing — run `npm run build:prod` first.');
  process.exit(1);
}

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

const pkg = JSON.parse(fs.readFileSync(dist('package.json'), 'utf-8'));
const webTypesPath = dist(pkg['web-types'] || 'web-types.json');
const webTypes = fs.existsSync(webTypesPath)
  ? JSON.parse(fs.readFileSync(webTypesPath, 'utf-8'))
  : null;
const elements = webTypes?.contributions?.html?.elements || [];
const container = elements.find((el) => el.name === 'swiper-container');
const slide = elements.find((el) => el.name === 'swiper-slide');

// The chunk's only export is getParams (rollup mangles the export name).
const getParamsModule = await import(dist('shared/get-element-params.mjs'));
const getParams = Object.values(getParamsModule).find((v) => typeof v === 'function');

const camelCase = (name) => name.replace(/-[a-z]/g, (l) => l[1].toUpperCase());
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Flattens passedParams into the camelCase names an attribute would produce:
// { navigation: { nextEl } } -> ['navigation', 'navigationNextEl'].
const acceptedNames = (passedParams) =>
  Object.entries(passedParams).flatMap(([key, value]) => [
    key,
    ...(isPlainObject(value)
      ? Object.keys(value).map((sub) => `${key}${sub.charAt(0).toUpperCase()}${sub.slice(1)}`)
      : []),
  ]);
const parseAttribute = (name, value = 'x') =>
  getParams({ attributes: [{ name, value }] }).passedParams;

await check('package.json points `web-types` at the generated file', () => {
  assert.equal(pkg['web-types'], './web-types.json');
  assert.ok(webTypes, `${webTypesPath} is missing`);
});

await check('web-types.json has the required top-level shape', () => {
  assert.equal(webTypes.name, pkg.name);
  assert.equal(webTypes.version, pkg.version);
  assert.equal(webTypes['description-markup'], 'markdown');
  assert.ok(container, 'swiper-container element missing');
  assert.ok(slide, 'swiper-slide element missing');
});

await check('swiper-container lists core and module attributes once each', () => {
  const names = container.attributes.map((a) => a.name);
  assert.equal(new Set(names).size, names.length, 'duplicate attribute names');
  for (const name of [
    'slides-per-view',
    'space-between',
    'loop',
    'navigation',
    'navigation-next-el',
    'pagination-clickable',
    'autoplay-delay',
    'free-mode-enabled',
  ]) {
    assert.ok(names.includes(name), `${name} missing`);
  }
  for (const name of ['modules', 'inject-styles', 'pagination-render-bullet']) {
    assert.ok(!names.includes(name), `${name} can't be set from an attribute`);
  }
  for (const name of ['loop', 'navigation', 'free-mode']) {
    const attr = container.attributes.find((a) => a.name === name);
    assert.equal(attr.value.required, false, `bare \`${name}\` attribute should be allowed`);
  }
  for (const attr of container.attributes) {
    assert.match(attr.name, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${attr.name} is not kebab-case`);
    assert.ok(attr.description, `${attr.name} has no description`);
  }
});

await check('every swiper-container attribute is accepted by the element', () => {
  assert.equal(typeof getParams, 'function');
  assert.deepEqual(parseAttribute('not-a-swiper-param'), {}, 'unknown attributes are dropped');
  const ignored = container.attributes
    .map((a) => a.name)
    .filter((name) => !acceptedNames(parseAttribute(name)).includes(camelCase(name)));
  assert.deepEqual(ignored, []);
});

await check('module attributes that repeat the module name keep their full option name', () => {
  // e.g. navigation.navigationDisabledClass: splitting the attribute on `navigation-` used to
  // drop everything after the second occurrence and store the value under an empty key.
  assert.deepEqual(parseAttribute('navigation-navigation-disabled-class', 'off'), {
    navigation: { navigationDisabledClass: 'off' },
  });
  assert.deepEqual(parseAttribute('thumbs-thumbs-container-class', 'thumbs'), {
    thumbs: { thumbsContainerClass: 'thumbs' },
  });
});

await check('swiper-container events use the default `swiper` prefix', () => {
  const names = container.js.events.map((e) => e.name);
  for (const name of ['swiperslidechange', 'swiperreachend', 'swiperautoplaytimeleft']) {
    assert.ok(names.includes(name), `${name} missing`);
  }
  assert.ok(names.every((name) => /^swiper[a-z]+$/.test(name)));
});

await check('swiper-slide lists the lazy attribute', () => {
  assert.deepEqual(
    slide.attributes.map((a) => a.name),
    ['lazy'],
  );
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
