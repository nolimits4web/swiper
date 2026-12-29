import type { Swiper } from '../core';

// Where the slides start in the coordinates of their offsetLeft/offsetTop. Slides are positioned in
// the wrapper, but the ones of Swiper Element are in its light DOM: their offset is counted from the
// host (or from its positioned parent) and includes everything between it and the wrapper, such as
// the padding of the host. With `slide-N` slots they are in the wrapper too.
export function getSlidesStart(swiper: Swiper): number {
  const { el, wrapperEl, slidesEl } = swiper;
  if (slidesEl === wrapperEl) return 0;
  return swiper.isHorizontal()
    ? el.offsetLeft + wrapperEl.offsetLeft
    : el.offsetTop + wrapperEl.offsetTop;
}

export default function updateSlidesOffset(this: Swiper): void {
  const swiper = this;
  const slides = swiper.slides;
  const start = getSlidesStart(swiper);
  for (let i = 0; i < slides.length; i += 1) {
    slides[i]!.swiperSlideOffset =
      (swiper.isHorizontal() ? slides[i]!.offsetLeft : slides[i]!.offsetTop) -
      start -
      swiper.cssOverflowAdjustment();
  }
}
