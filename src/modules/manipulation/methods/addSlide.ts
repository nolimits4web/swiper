import type { Swiper } from '../../../core/core';
import { setInnerHTML } from '../../../shared/utils';

type SlideInput = HTMLElement | string | Array<HTMLElement | string>;

export default function addSlide(this: Swiper, index: number, slides: SlideInput): void {
  const swiper = this;
  const { params, activeIndex, slidesEl } = swiper;
  let activeIndexBuffer = activeIndex;
  if (params.loop) {
    activeIndexBuffer -= swiper.loopedSlides ?? 0;
    swiper.loopDestroy();
    swiper.recalcSlides();
  }
  const baseLength = swiper.slides.length;
  if (index <= 0) {
    swiper.prependSlide(slides);
    return;
  }
  if (index >= baseLength) {
    swiper.appendSlide(slides);
    return;
  }

  // parse the strings before detaching any slide, because parsing can throw (Trusted Types)
  const newSlides: HTMLElement[] = [];
  (Array.isArray(slides) ? slides : [slides]).forEach((slide) => {
    let slideEl = slide;
    if (typeof slideEl === 'string') {
      const tempDOM = document.createElement('div');
      setInnerHTML(tempDOM, slideEl);
      slideEl = tempDOM.children[0] as HTMLElement;
    }
    if (slideEl) newSlides.push(slideEl);
  });
  const newActiveIndex =
    activeIndexBuffer > index ? activeIndexBuffer + newSlides.length : activeIndexBuffer;

  const slidesBuffer: HTMLElement[] = [];
  for (let i = baseLength - 1; i >= index; i -= 1) {
    const currentSlide = swiper.slides[i];
    if (!currentSlide) continue;
    currentSlide.remove();
    slidesBuffer.unshift(currentSlide);
  }

  newSlides.forEach((slide) => slidesEl.append(slide));

  for (let i = 0; i < slidesBuffer.length; i += 1) {
    slidesEl.append(slidesBuffer[i]!);
  }

  swiper.recalcSlides();

  if (params.loop) {
    swiper.loopCreate();
  }
  if (!params.observer || swiper.isElement) {
    swiper.update();
  }
  if (params.loop) {
    swiper.slideTo(newActiveIndex + (swiper.loopedSlides ?? 0), 0, false);
  } else {
    swiper.slideTo(newActiveIndex, 0, false);
  }
}
