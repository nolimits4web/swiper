import { elementChildren } from '../../shared/utils';
import type { Swiper } from '../core';

// Loop module re-orders slides and stashes their original index in this
// runtime property so we can rebuild the source order on destroy.
interface LoopSlideEl extends HTMLElement {
  swiperSlideIndex?: number;
  swiperLoopMoveDOM?: boolean;
}

function restoreLoopSlidesOrder(swiper: Swiper): LoopSlideEl[] {
  const { params, slidesEl } = swiper;
  const currentSlides = elementChildren(
    slidesEl,
    `.${params.slideClass}, swiper-slide`,
  ) as LoopSlideEl[];

  const seenIndexes = new Set<number>();
  let lastKnownPos = -1;
  const slideIndexes = currentSlides.map((slideEl, i) => {
    let index: number | null = null;
    if (typeof slideEl.swiperSlideIndex !== 'undefined') {
      index = slideEl.swiperSlideIndex;
    } else {
      const attr = slideEl.getAttribute('data-swiper-slide-index');
      if (attr !== null && attr !== '') {
        const parsed = Number(attr);
        if (Number.isInteger(parsed) && parsed >= 0) {
          index = parsed;
        }
      }
    }
    if (index !== null && !seenIndexes.has(index)) {
      seenIndexes.add(index);
      lastKnownPos = i;
      return index;
    }
    return null;
  });

  const leadingSlides: LoopSlideEl[] = [];
  const trailingSlides: LoopSlideEl[] = [];
  const indexedGroups: Array<LoopSlideEl[] | undefined> = [];
  let lastIndexedGroup: LoopSlideEl[] | undefined;

  currentSlides.forEach((slideEl, i) => {
    const index = slideIndexes[i]!;
    if (index !== null) {
      const group = [slideEl];
      indexedGroups[index] = group;
      lastIndexedGroup = group;
    } else if (!lastIndexedGroup) {
      leadingSlides.push(slideEl);
    } else if (i > lastKnownPos) {
      trailingSlides.push(slideEl);
    } else {
      lastIndexedGroup.push(slideEl);
    }
  });

  const newSlidesOrder: LoopSlideEl[] = [...leadingSlides];
  indexedGroups.forEach((group) => {
    if (group) newSlidesOrder.push(...group);
  });
  newSlidesOrder.push(...trailingSlides);

  const orderChanged = newSlidesOrder.some((slideEl, i) => slideEl !== currentSlides[i]);
  if (orderChanged) {
    swiper.__preventObserver__ = true;
    newSlidesOrder.forEach((slideEl) => {
      slideEl.swiperLoopMoveDOM = true;
      slidesEl.append(slideEl);
      slideEl.swiperLoopMoveDOM = false;
    });
    requestAnimationFrame(() => {
      swiper.__preventObserver__ = false;
    });
  }

  return newSlidesOrder;
}

function hasLoopSlidesChanged(swiper: Swiper): boolean {
  const { params, slidesEl } = swiper;
  if (
    !swiper.initialized ||
    !params.loop ||
    !slidesEl ||
    (swiper.virtual && params.virtual?.enabled)
  ) {
    return false;
  }
  const domSlides = elementChildren(slidesEl, `.${params.slideClass}, swiper-slide`);
  if (domSlides.length !== swiper.slides.length) return true;
  const seen = new Set<number>();
  for (let i = 0; i < domSlides.length; i += 1) {
    const slideEl = domSlides[i]!;
    if (slideEl !== swiper.slides[i]) return true;
    const attr = slideEl.getAttribute('data-swiper-slide-index');
    if (attr === null || attr === '') return true;
    const idx = Number(attr);
    if (!Number.isInteger(idx) || idx < 0 || idx >= domSlides.length || seen.has(idx)) {
      return true;
    }
    seen.add(idx);
  }
  return false;
}

export function syncLoopSlides(swiper: Swiper): boolean {
  if (!hasLoopSlidesChanged(swiper)) return false;

  const { params, slidesEl } = swiper;
  const gridEnabled = !!(swiper.grid && params.grid && params.grid.rows! > 1);
  const activeSlideEl =
    swiper.slides.find((el) => el.classList.contains(params.slideActiveClass!)) ??
    swiper.slides[swiper.activeIndex];
  const previousRealIndex = swiper.realIndex;

  let orderedSlides: Element[] = restoreLoopSlidesOrder(swiper);

  if (params.loopAddBlankSlides && (params.slidesPerGroup! > 1 || gridEnabled)) {
    const blankSlides = elementChildren(slidesEl, `.${params.slideBlankClass}`);
    if (blankSlides.length > 0) {
      swiper.__preventObserver__ = true;
      blankSlides.forEach((el) => el.remove());
      requestAnimationFrame(() => {
        swiper.__preventObserver__ = false;
      });
      orderedSlides = elementChildren(slidesEl, `.${params.slideClass}, swiper-slide`);
    }
  }

  // Stamp sequential indexes before updateSlides() so listeners such as a11y read
  // the refreshed data-swiper-slide-index when slidesLengthChange fires (#7995).
  orderedSlides.forEach((el, index) => {
    el.setAttribute('data-swiper-slide-index', String(index));
  });

  swiper.updateSlides();
  if (params.watchOverflow) {
    swiper.checkOverflow();
  }

  if (swiper.slides.length === 0) {
    return true;
  }

  const activeIndexInOrdered = activeSlideEl ? swiper.slides.indexOf(activeSlideEl) : -1;
  const maxIndex = Math.max(
    (gridEnabled ? Math.ceil(swiper.slides.length / params.grid!.rows!) : swiper.slides.length) - 1,
    0,
  );
  const targetIndex =
    activeIndexInOrdered >= 0
      ? gridEnabled
        ? Math.floor(activeIndexInOrdered / params.grid!.rows!)
        : activeIndexInOrdered
      : Math.min(Math.max(previousRealIndex || 0, 0), maxIndex);

  swiper.activeIndex = targetIndex;
  swiper.updateSlidesClasses();
  swiper.loopCreate();

  const prevLoopFix = swiper.__loopFixInProgress__;
  const realIndexChanged = targetIndex !== previousRealIndex;
  if (!realIndexChanged) {
    swiper.__loopFixInProgress__ = true;
  }
  swiper.slideTo(swiper.activeIndex, 0, false, true);
  if (!realIndexChanged) {
    swiper.__loopFixInProgress__ = prevLoopFix;
  }

  return true;
}

export default function loopDestroy(this: Swiper): void {
  const swiper = this;
  const { params, slidesEl } = swiper;
  if (!params.loop || !slidesEl || (swiper.virtual && swiper.params.virtual?.enabled)) return;
  swiper.recalcSlides();

  restoreLoopSlidesOrder(swiper);
  swiper.slides.forEach((slideEl) => {
    slideEl.removeAttribute('data-swiper-slide-index');
  });
  swiper.recalcSlides();
  swiper.slideTo(swiper.realIndex, 0);
}
