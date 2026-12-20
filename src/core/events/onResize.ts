import type { Swiper } from '../core';
import { getLoopOffset, supportsLoopOffset } from '../loop/loopOffset';

export default function onResize(this: Swiper): void {
  const swiper = this;

  const { params, el } = swiper;

  if (el && el.offsetWidth === 0) return;

  // updateSlides() measures slides with their margins reset, and WebKit re-snaps the wrapper after
  // that layout - applying it after the re-seat below, short of the slide by the margins before it.
  // Keep snapping off until the next frame, as slideTo() does for virtual slides.
  const { wrapperEl } = swiper;
  const snapType = params.cssMode && wrapperEl ? wrapperEl.style.scrollSnapType : 'none';
  if (snapType !== 'none') {
    wrapperEl.style.scrollSnapType = 'none';
    requestAnimationFrame(() => {
      if (!swiper.destroyed) wrapperEl.style.scrollSnapType = snapType;
    });
  }

  const hadLoopOffset = !!swiper.loopOffsetSlide;

  // Breakpoints
  if (params.breakpoints) {
    swiper.setBreakpoint();
  }

  // Save locks
  const { allowSlideNext, allowSlidePrev, snapGrid } = swiper;

  const isVirtual = swiper.virtual && swiper.params.virtual?.enabled;

  // Disable locks on resize
  swiper.allowSlideNext = true;
  swiper.allowSlidePrev = true;

  swiper.updateSize();
  swiper.updateSlides();

  swiper.updateSlidesClasses();
  const isVirtualLoop = isVirtual && params.loop;
  const needsLoopResize =
    (hadLoopOffset && supportsLoopOffset(swiper)) ||
    (swiper.loopOffsetDistance && getLoopOffset(swiper, swiper.maxTranslate()));
  if (
    (params.slidesPerView === 'auto' || (params.slidesPerView as number) > 1) &&
    swiper.isEnd &&
    !swiper.isBeginning &&
    !swiper.params.centeredSlides &&
    !isVirtualLoop
  ) {
    const slidesLength = isVirtual ? swiper.virtual.slides.length : swiper.slides.length;
    swiper.slideTo(slidesLength - 1, 0, false, true);
  } else {
    if (swiper.params.loop && !isVirtual) {
      if (!needsLoopResize) swiper.slideToLoop(swiper.realIndex, 0, false, true);
    } else {
      swiper.slideTo(swiper.activeIndex, 0, false, true);
    }
  }

  // In cssMode the re-seat only writes the scroll position, and where the browser had already put
  // the wrapper there no scroll event follows to bring translate and progress up to date.
  if (params.cssMode && swiper.onScroll) swiper.onScroll();

  if (swiper.autoplay && swiper.autoplay.running && swiper.autoplay.paused) {
    type AutoplayResize = { resizeTimeout?: ReturnType<typeof setTimeout> };
    const autoplay = swiper.autoplay as typeof swiper.autoplay & AutoplayResize;
    clearTimeout(autoplay.resizeTimeout);
    autoplay.resizeTimeout = setTimeout(() => {
      if (swiper.autoplay && swiper.autoplay.running && swiper.autoplay.paused) {
        swiper.autoplay.resume();
      }
    }, 500);
  }
  // Return locks after resize
  swiper.allowSlidePrev = allowSlidePrev;
  swiper.allowSlideNext = allowSlideNext;

  if (swiper.params.watchOverflow && snapGrid !== swiper.snapGrid) {
    swiper.checkOverflow();
  }

  if (!needsLoopResize || swiper.destroyed) return;

  // A resize from a slide start callback precedes registration of the transitionend handler.
  if (!swiper.animating && parseFloat(wrapperEl.style.transitionDuration)) {
    queueMicrotask(() => resizeLoop(swiper));
  } else {
    resizeLoop(swiper);
  }
}

function resizeLoop(swiper: Swiper): void {
  if (swiper.destroyed || !supportsLoopOffset(swiper)) return;
  const index = swiper.getSlideIndexByData(swiper.realIndex);
  if (!swiper.animating || !swiper.onSlideToWrapperTransitionEnd) {
    swiper.slideTo(index, 0, false, true);
    return;
  }

  const target = -swiper.snapGrid[Math.min(index, swiper.snapGrid.length - 1)]!;
  if (target === (swiper.rtlTranslate ? -swiper.translate : swiper.translate)) {
    // Keep previousIndex intact for the pending slideChangeTransitionEnd.
    swiper.updateProgress(target);
    return;
  }

  // Replacing the transform cancels the native transitionend.
  swiper.setTransition(0);
  swiper.updateProgress(target);
  swiper.setTranslate(target);
  if (!swiper.destroyed && index !== swiper.activeIndex) {
    swiper.updateActiveIndex(index);
    swiper.updateSlidesClasses();
  }
  if (!swiper.destroyed) swiper.onSlideToWrapperTransitionEnd?.call(swiper.wrapperEl);
}
