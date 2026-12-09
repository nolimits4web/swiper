import type { Swiper } from '../core';

type ClassEntry = string | Record<string, unknown>;

function prepareClasses(entries: ClassEntry[], prefix: string): string[] {
  const resultClasses: string[] = [];
  entries.forEach((item) => {
    if (typeof item === 'object') {
      Object.keys(item).forEach((classNames) => {
        if (item[classNames]) {
          resultClasses.push(prefix + classNames);
        }
      });
    } else if (typeof item === 'string') {
      resultClasses.push(prefix + item);
    }
  });
  return resultClasses;
}

export function syncSubgridClass(swiper: Swiper): void {
  const { el, classNames, params } = swiper;
  if (!el || typeof el === 'string') return;
  const subgridClass = `${params.containerModifierClass}subgrid`;
  const hasClass = el.classList.contains(subgridClass);
  if (params.subgrid && !hasClass) {
    el.classList.add(subgridClass);
    if (!classNames.includes(subgridClass)) classNames.push(subgridClass);
    swiper.emitContainerClasses();
  } else if (!params.subgrid && hasClass) {
    el.classList.remove(subgridClass);
    const index = classNames.indexOf(subgridClass);
    if (index >= 0) classNames.splice(index, 1);
    swiper.emitContainerClasses();
  }
}

export default function addClasses(this: Swiper): void {
  const swiper = this;
  const { classNames, params, rtl, el, device } = swiper;
  // oxfmt-ignore
  const suffixes = prepareClasses([
    'initialized',
    params.direction!,
    { 'free-mode': swiper.params.freeMode && params.freeMode!.enabled },
    { 'autoheight': params.autoHeight },
    { 'subgrid': params.subgrid },
    { 'rtl': rtl },
    { 'grid': params.grid && params.grid.rows! > 1 },
    { 'grid-column': params.grid && params.grid.rows! > 1 && params.grid.fill === 'column' },
    { 'android': device.android },
    { 'ios': device.ios },
    { 'css-mode': params.cssMode },
    { 'centered': params.cssMode && params.centeredSlides },
    { 'watch-progress': params.watchSlidesProgress },
  ], params.containerModifierClass!);
  classNames.push(...suffixes);
  el.classList.add(...classNames);
  swiper.emitContainerClasses();
}
