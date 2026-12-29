import type { Swiper } from '../core';

export default function slidePrev(
  this: Swiper,
  speed?: number,
  runCallbacks = true,
  internal?: boolean,
): boolean | Swiper {
  const swiper = this;
  const { params, rtlTranslate, enabled, animating } = swiper;
  let { snapGrid, slidesGrid } = swiper;
  if (!enabled || swiper.destroyed) return swiper;
  if (typeof speed === 'undefined') {
    speed = swiper.params.speed;
  }

  const isVirtual = swiper.virtual && params.virtual?.enabled;

  if (params.loop) {
    if (animating && !isVirtual && params.loopPreventsSliding) return false;

    const { activeIndex } = swiper;
    swiper.loopFix({ direction: 'prev' });
    swiper._clientLeft = swiper.wrapperEl.clientLeft;
    // With slidesPerView: 'auto' loopFix() rebuilds the grids. When it moves slides, activeIndex
    // and the translate change too, otherwise the translate still belongs to the old grids (#8101)
    if (swiper.activeIndex !== activeIndex) {
      snapGrid = swiper.snapGrid;
      slidesGrid = swiper.slidesGrid;
    }
  }
  const translate = rtlTranslate ? swiper.translate : -swiper.translate;

  function normalize(val: number): number {
    if (val < 0) return -Math.floor(Math.abs(val));
    return Math.floor(val);
  }
  const normalizedTranslate = normalize(translate);
  const normalizedSnapGrid = snapGrid.map((val) => normalize(val));

  const isFreeMode = params.freeMode && params.freeMode.enabled;
  let prevSnap: number | undefined = snapGrid[normalizedSnapGrid.indexOf(normalizedTranslate) - 1];
  if (typeof prevSnap === 'undefined' && (params.cssMode || isFreeMode)) {
    let prevSnapIndex: number | undefined;
    snapGrid.forEach((snap, snapIndex) => {
      if (normalizedTranslate >= snap) {
        prevSnapIndex = snapIndex;
      }
    });
    if (typeof prevSnapIndex !== 'undefined') {
      prevSnap = isFreeMode
        ? snapGrid[prevSnapIndex]
        : snapGrid[prevSnapIndex > 0 ? prevSnapIndex - 1 : prevSnapIndex];
    }
  }
  let prevIndex = 0;
  if (typeof prevSnap !== 'undefined') {
    prevIndex = slidesGrid.indexOf(prevSnap);
    if (prevIndex < 0) prevIndex = swiper.activeIndex - 1;
    if (
      params.slidesPerView === 'auto' &&
      params.slidesPerGroup === 1 &&
      params.slidesPerGroupAuto
    ) {
      // slidesPerViewDynamic('previous') counts from activeIndex, so step from there (stepping
      // from prevSnap's index overshoots by one); always move back at least one slide (#8235)
      const prevSlidesInView = swiper.slidesPerViewDynamic('previous', true) - 1;
      prevIndex = Math.max(swiper.activeIndex - Math.max(prevSlidesInView, 1), 0);
    }
  }
  if (params.rewind && swiper.isBeginning) {
    const lastIndex =
      swiper.params.virtual?.enabled && swiper.virtual
        ? swiper.virtual.slides.length - 1
        : swiper.slides.length - 1;
    return swiper.slideTo(lastIndex, speed, runCallbacks, internal);
  } else if (params.loop && swiper.activeIndex === 0 && params.cssMode) {
    requestAnimationFrame(() => {
      swiper.slideTo(prevIndex, speed, runCallbacks, internal);
    });
    return true;
  }
  return swiper.slideTo(prevIndex, speed, runCallbacks, internal);
}
