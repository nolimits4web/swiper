import classesToTokens from './classes-to-tokens';

// Attribute selectors keep class names like `2xl:w-4` valid without CSS.escape, which jsdom lacks
export default function classesToSelector(classes = ''): string {
  return classesToTokens(classes)
    .map((c) => `[class~=${JSON.stringify(c)}]`)
    .join('');
}
