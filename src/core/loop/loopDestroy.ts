import type { Swiper } from '../core';

// Loop module re-orders slides and stashes their original index in this
// runtime property so we can rebuild the source order on destroy.
interface LoopSlideEl extends HTMLElement {
  swiperSlideIndex?: number;
}

export default function loopDestroy(this: Swiper): void {
  const swiper = this;
  const { params, slidesEl } = swiper;
  if (!params.loop || !slidesEl || (swiper.virtual && swiper.params.virtual?.enabled)) return;
  swiper.recalcSlides();

  const newSlidesOrder: HTMLElement[] = [];
  swiper.slides.forEach((slideEl) => {
    const loopSlideEl = slideEl as LoopSlideEl;
    const index =
      typeof loopSlideEl.swiperSlideIndex === 'undefined'
        ? Number(slideEl.getAttribute('data-swiper-slide-index'))
        : loopSlideEl.swiperSlideIndex;
    newSlidesOrder[index] = slideEl;
  });
  swiper.slides.forEach((slideEl) => {
    slideEl.removeAttribute('data-swiper-slide-index');
  });
  newSlidesOrder.forEach((slideEl) => {
    slidesEl.append(slideEl);
  });
  swiper.recalcSlides();

  // With a grid, indexes are the ones of columns, and the slides are still tagged with the
  // columns they had in the loop order
  const rows = (swiper.grid && params.grid?.rows) || 1;
  if (rows > 1) {
    swiper.grid.initSlides(swiper.slides);
    swiper.slides.forEach((slideEl, index) => {
      swiper.grid.updateSlide(index, slideEl, swiper.slides);
    });
  }

  // The slide list may have shrunk below the current realIndex before the reloop (e.g. a
  // framework re-render switching from 7 slides to 5 while on slide 6 or 7, #8062). Sliding
  // to an index that no longer exists leaves no active slide for loopCreate() to rearrange
  // around, so the view ends up with a blank slide. Stay on the last slide instead.
  const slidesLength = swiper.slides.filter(
    (slideEl) => !slideEl.classList.contains(params.slideBlankClass!),
  ).length;
  const lastIndex = Math.max(Math.ceil(slidesLength / rows) - 1, 0);
  swiper.slideTo(Math.min(swiper.realIndex, lastIndex), 0);
}
