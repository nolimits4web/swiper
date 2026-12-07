// Generates `web-types.json` for Swiper Element, so JetBrains IDEs (and other tools that read
// the format, https://github.com/JetBrains/web-types) can complete and document
// `<swiper-container>` / `<swiper-slide>` attributes and events.
//
// Everything is derived from the sources the element itself uses, so the file can't drift:
// - attribute names from `paramsList` (params-list.ts) and `modulesParamsList`
//   (get-element-params.ts), the same lists `getParams()` reads attributes with;
// - descriptions, defaults and types from the JSDoc and types of `SwiperOptions`, including
//   the per-module augmentations;
// - event names from `SwiperEvents`, prefixed the same way the element dispatches them.
import path from 'path';
import * as url from 'url';

import chalk from 'chalk';
import elapsed from 'elapsed-time-logger';
import fs from 'fs-extra';
import { globby } from 'globby';
import ts from 'typescript';

import { outputDir } from './utils/output-dir.js';

const __dirname = url.fileURLToPath(new URL('.', import.meta.url));
const root = path.resolve(__dirname, '..');
const src = (p) => path.resolve(root, 'src', p);

const EVENTS_PREFIX = 'swiper';

const propToAttr = (name) => name.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`);

// Reads a top-level `const <name> = [...]` of string literals from a source file.
const readStringArray = (sourceFile, name) => {
  let result;
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name &&
      node.initializer
    ) {
      let init = node.initializer;
      while (ts.isAsExpression(init) || ts.isTypeAssertionExpression(init)) init = init.expression;
      result = init.elements.map((el) => el.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  if (!result) throw new Error(`web-types: \`${name}\` not found in ${sourceFile.fileName}`);
  return result;
};

// Params holding only modules, arrays or functions can't be written as an attribute string;
// they stay available as element properties.
const isAttributeValue = (type) => {
  const parts = type.isUnion() ? type.types : [type];
  return parts.some(
    (t) =>
      !(t.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) &&
      !t.getCallSignatures().length &&
      !(t.symbol && ['Array', 'ReadonlyArray'].includes(t.symbol.name)),
  );
};

export default async function buildWebTypes() {
  elapsed.start('web-types');
  const moduleFiles = await globby('src/modules/*/*.ts', { cwd: root, absolute: true });
  const coreFile = src('core/core.ts');
  const program = ts.createProgram([coreFile, ...moduleFiles], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    strict: true,
    skipLibCheck: true,
    noEmit: true,
  });
  const checker = program.getTypeChecker();
  const sourceFile = (p) =>
    program.getSourceFile(p) ||
    ts.createSourceFile(p, fs.readFileSync(p, 'utf-8'), ts.ScriptTarget.ES2022);

  const coreExports = checker.getExportsOfModule(
    checker.getSymbolAtLocation(program.getSourceFile(coreFile)),
  );
  const interfaceType = (name) =>
    checker.getDeclaredTypeOfSymbol(coreExports.find((s) => s.name === name));
  const describe = (symbol) => {
    const description = ts.displayPartsToString(symbol.getDocumentationComment(checker)).trim();
    const defaultTag = symbol.getJsDocTags(checker).find((tag) => tag.name === 'default');
    return {
      ...(description ? { description } : {}),
      ...(defaultTag?.text ? { default: ts.displayPartsToString(defaultTag.text).trim() } : {}),
    };
  };
  const typeOf = (symbol) => checker.getNonNullableType(checker.getTypeOfSymbol(symbol));
  const toAttribute = (name, symbol) => {
    const type = typeOf(symbol);
    const typeString = checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation);
    // A bare attribute (`<swiper-container loop navigation>`) is parsed as `true`.
    const acceptsTrue = (type.isUnion() ? type.types : [type]).some(
      (t) => t.flags & ts.TypeFlags.BooleanLike,
    );
    return {
      name,
      ...describe(symbol),
      value: { type: typeString, ...(acceptsTrue ? { required: false } : {}) },
    };
  };

  const optionsType = interfaceType('SwiperOptions');
  const option = (name) => optionsType.getProperty(name);

  const paramsList = readStringArray(
    sourceFile(src('components-shared/params-list.ts')),
    'paramsList',
  );
  const modulesParamsList = readStringArray(
    sourceFile(src('components-shared/get-element-params.ts')),
    'modulesParamsList',
  );

  const attributes = [];
  paramsList.forEach((rawName) => {
    const name = rawName.replace('_', '');
    const symbol = option(name);
    if (!symbol || !isAttributeValue(checker.getTypeOfSymbol(symbol))) return;
    attributes.push(toAttribute(propToAttr(name), symbol));
  });
  modulesParamsList.forEach((moduleAttr) => {
    const symbol = option(moduleAttr.replace(/-[a-z]/g, (l) => l[1].toUpperCase()));
    if (!symbol) return;
    const type = typeOf(symbol);
    const objectTypes = (type.isUnion() ? type.types : [type]).filter(
      (t) => t.flags & ts.TypeFlags.Object,
    );
    const seen = new Set();
    objectTypes.forEach((t) => {
      checker.getPropertiesOfType(t).forEach((sub) => {
        const name = `${moduleAttr}-${propToAttr(sub.name)}`;
        if (seen.has(name) || !isAttributeValue(checker.getTypeOfSymbol(sub))) return;
        seen.add(name);
        attributes.push(toAttribute(name, sub));
      });
    });
  });

  const events = checker
    .getPropertiesOfType(interfaceType('SwiperEvents'))
    .filter((symbol) => !symbol.name.includes('_'))
    .map((symbol) => ({
      name: `${EVENTS_PREFIX}${symbol.name.toLowerCase()}`,
      ...describe(symbol),
    }));

  const pkg = await fs.readJson(path.resolve(root, 'src/copy/package.json'));
  const webTypes = {
    $schema: 'https://json.schemastore.org/web-types',
    name: pkg.name,
    version: pkg.version,
    'description-markup': 'markdown',
    'js-types-syntax': 'typescript',
    contributions: {
      html: {
        elements: [
          {
            name: 'swiper-container',
            description: `Swiper Element container. Attributes are Swiper parameters in kebab-case; events are dispatched with the \`${EVENTS_PREFIX}\` prefix (see \`events-prefix\`).`,
            'doc-url': 'https://swiperjs.com/element',
            attributes,
            js: { events },
          },
          {
            name: 'swiper-slide',
            description: 'Swiper Element slide.',
            'doc-url': 'https://swiperjs.com/element',
            attributes: [
              {
                name: 'lazy',
                description:
                  'Adds a lazy preloader to the slide (use with `loading="lazy"` images).',
                value: { type: 'boolean', required: false },
              },
            ],
          },
        ],
      },
    },
  };

  await fs.writeFile(
    path.resolve(root, outputDir, 'web-types.json'),
    `${JSON.stringify(webTypes, null, 2)}\n`,
  );
  elapsed.end('web-types', chalk.green('Web types build completed!'));
}
