import { showWarning } from '../../shared/utils';
import type { Swiper } from '../core';
import { resetLoopOffset, updateLoopOffset } from './loopOffset';

// Grid module tags slide elements with their column index at layout time
// (see src/modules/grid/grid.ts → updateSlide); loop also stamps a
// short-lived `swiperLoopMoveDOM` flag so the observer can ignore the
// shuffle.
interface LoopSlideEl extends HTMLElement {
  column?: number;
  swiperLoopMoveDOM?: boolean;
}

interface LoopFixOptions {
  slideRealIndex?: number;
  slideTo?: boolean;
  direction?: 'prev' | 'next';
  setTranslate?: boolean;
  activeSlideIndex?: number;
  initial?: boolean;
  byController?: boolean;
  byMousewheel?: boolean;
}

export default function loopFix(this: Swiper, options: LoopFixOptions = {}): void {
  const {
    slideRealIndex,
    slideTo = true,
    direction,
    setTranslate,
    activeSlideIndex: activeSlideIndexParam,
    initial,
    byController,
    byMousewheel,
  } = options;
  let activeSlideIndex = activeSlideIndexParam;
  const swiper = this;

  if (!swiper.params.loop) return;
  // A locked slider (watchOverflow, all slides fit) can't move, so there is nothing to loop:
  // keep the original slide order and don't warn about too few slides (#8228)
  if (swiper.params.watchOverflow && swiper.isLocked) return;
  swiper.emit('beforeLoopFix');
  // The compensating slideTo() teleports below change indexes/translate without any
  // observable slide change, so updateActiveIndex() must not emit index-change events
  // while this flag is set (otherwise pagination flickers mid-drag, see #8015)
  swiper.__loopFixInProgress__ = true;
  const { slides, allowSlidePrev, allowSlideNext, slidesEl, params } = swiper;
  const { centeredSlides, slidesOffsetBefore, slidesOffsetAfter, initialSlide } = params;
  const bothDirections = centeredSlides || !!slidesOffsetBefore || !!slidesOffsetAfter;

  swiper.allowSlidePrev = true;
  swiper.allowSlideNext = true;

  if (swiper.virtual && params.virtual?.enabled) {
    if (slideTo) {
      const virtualSlidesLength = swiper.virtual.slides.length;
      const virtualSlidesBefore = swiper.virtual.slidesBefore ?? 0;
      if (!bothDirections && swiper.snapIndex === 0) {
        swiper.slideTo(virtualSlidesLength, 0, false, true);
      } else if (bothDirections && swiper.snapIndex < (params.slidesPerView as number)) {
        swiper.slideTo(virtualSlidesLength + swiper.snapIndex, 0, false, true);
      } else if (swiper.snapIndex === swiper.snapGrid.length - 1) {
        swiper.slideTo(virtualSlidesBefore, 0, false, true);
      }
    }
    swiper.allowSlidePrev = allowSlidePrev;
    swiper.allowSlideNext = allowSlideNext;
    swiper.__loopFixInProgress__ = false;
    swiper.emit('loopFix');
    return;
  }
  let slidesPerView: number = params.slidesPerView as number;
  if ((slidesPerView as unknown) === 'auto') {
    slidesPerView = swiper.slidesPerViewDynamic();
  } else {
    slidesPerView = Math.ceil(parseFloat(String(params.slidesPerView)));
    if (bothDirections && slidesPerView % 2 === 0) {
      slidesPerView = slidesPerView + 1;
    }
  }

  const slidesPerGroup: number = params.slidesPerGroupAuto
    ? slidesPerView
    : (params.slidesPerGroup as number);
  // How many slides the before/after offsets are worth. Unlike centeredSlides
  // (which hides ~slidesPerView / 2 slides on each side), an offset hides only
  // offset / slideSize slides, so sizing the loop buffer from slidesPerView / 2
  // would teleport further than the snapGrid allows with few slides (#8203).
  // Offsets accept a legacy function form at runtime (see updateSlides), so
  // narrow before doing math on them.
  const resolveOffset = (value: number | ((this: Swiper) => number) | undefined): number =>
    (typeof value === 'function' ? value.call(swiper) : value) || 0;
  const slidesGridStep =
    swiper.slidesGrid.length > 1
      ? (swiper.slidesGrid[swiper.slidesGrid.length - 1]! - swiper.slidesGrid[0]!) /
        (swiper.slidesGrid.length - 1)
      : swiper.size;
  const offsetSlidesBefore =
    slidesGridStep > 0 ? resolveOffset(slidesOffsetBefore) / slidesGridStep : 0;
  const offsetSlidesAfter =
    slidesGridStep > 0 ? resolveOffset(slidesOffsetAfter) / slidesGridStep : 0;
  let loopedSlides = bothDirections
    ? Math.max(
        slidesPerGroup,
        (centeredSlides ? Math.ceil(slidesPerView / 2) : 0) +
          Math.ceil(Math.max(offsetSlidesBefore, offsetSlidesAfter)),
      )
    : slidesPerGroup;

  if (loopedSlides % slidesPerGroup !== 0) {
    loopedSlides += slidesPerGroup - (loopedSlides % slidesPerGroup);
  }
  loopedSlides += params.loopAdditionalSlides!;
  swiper.loopedSlides = loopedSlides;
  const gridEnabled = swiper.grid && params.grid && params.grid.rows! > 1;

  if (
    slides.length < slidesPerView + loopedSlides ||
    (swiper.params.effect === 'cards' && slides.length < slidesPerView + loopedSlides * 2)
  ) {
    showWarning(
      'Swiper Loop Warning: The number of slides is not enough for loop mode, it will be disabled or not function properly. You need to add more slides (or make duplicates) or lower the values of slidesPerView and slidesPerGroup parameters',
    );
  } else if (gridEnabled && params.grid!.fill === 'row') {
    showWarning('Swiper Loop Warning: Loop mode is not compatible with grid.fill = `row`');
  }

  const prependSlidesIndexes: number[] = [];
  const appendSlidesIndexes: number[] = [];

  const cols = gridEnabled ? Math.ceil(slides.length / params.grid!.rows!) : slides.length;

  // The active slide must be able to sit between loopedSlides on each side; when there are
  // too few slides for that (e.g. loopAdditionalSlides, which the cards effect sets to 2-3),
  // every index falls into the prepend branch and nothing is ever appended, so forward
  // navigation gets stuck (#8008). Shrink the buffer to what the slides can hold, keeping
  // it a whole number of groups and leaving one slide to spare: with none, the forward
  // loopFix in onTouchMove fires right at drag start and appends the active slide itself.
  if (loopedSlides > (cols - slidesPerView) / 2) {
    loopedSlides = Math.max(
      slidesPerGroup,
      Math.floor((cols - slidesPerView - 1) / 2 / slidesPerGroup) * slidesPerGroup,
    );
    swiper.loopedSlides = loopedSlides;
  }

  const isInitialOverflow =
    initial && cols - (initialSlide as number) < slidesPerView && !bothDirections;

  let activeIndex = isInitialOverflow ? (initialSlide as number) : swiper.activeIndex;

  if (typeof activeSlideIndex === 'undefined') {
    activeSlideIndex = swiper.getSlideIndex(
      slides.find((el) => el.classList.contains(params.slideActiveClass!))!,
    );
  } else {
    activeIndex = activeSlideIndex;
  }

  const isNext = direction === 'next' || !direction;
  const isPrev = direction === 'prev' || !direction;

  let slidesPrepended = 0;
  let slidesAppended = 0;

  const activeColIndex = gridEnabled
    ? ((slides[activeSlideIndex] as LoopSlideEl).column ?? 0)
    : activeSlideIndex;
  const activeColIndexWithShift =
    activeColIndex +
    (bothDirections && typeof setTranslate === 'undefined'
      ? (centeredSlides ? -slidesPerView / 2 + 0.5 : 0) - offsetSlidesBefore
      : 0);
  // prepend last slides before start
  if (activeColIndexWithShift < loopedSlides) {
    slidesPrepended = Math.max(loopedSlides - activeColIndexWithShift, slidesPerGroup);
    // prepend exactly what the compensating slideTo() below shifts by (like the append branch)
    for (let i = 0; i < slidesPrepended; i += 1) {
      const index = i - Math.floor(i / cols) * cols;
      if (gridEnabled) {
        const colIndexToPrepend = cols - index - 1;
        for (let j = slides.length - 1; j >= 0; j -= 1) {
          if ((slides[j] as LoopSlideEl).column === colIndexToPrepend) prependSlidesIndexes.push(j);
        }
      } else {
        prependSlidesIndexes.push(cols - index - 1);
      }
    }
  } else if (activeColIndexWithShift + slidesPerView > cols - loopedSlides) {
    slidesAppended = Math.max(activeColIndexWithShift - (cols - loopedSlides * 2), slidesPerGroup);
    if (isInitialOverflow) {
      slidesAppended = Math.max(
        slidesAppended,
        slidesPerView - cols + (initialSlide as number) + 1,
      );
    }
    // The view must still fit inside the slides afterwards. With a forced activeSlideIndex far
    // to the right (slideToLoop) and a buffer shrunk by the cap above, the formula above can
    // come up short and leave the end of the view empty (#8253)
    slidesAppended = Math.max(
      slidesAppended,
      Math.ceil(activeColIndexWithShift + slidesPerView - cols),
    );

    for (let i = 0; i < slidesAppended; i += 1) {
      const index = i - Math.floor(i / cols) * cols;
      if (gridEnabled) {
        slides.forEach((slide, slideIndex) => {
          if ((slide as LoopSlideEl).column === index) appendSlidesIndexes.push(slideIndex);
        });
      } else {
        appendSlidesIndexes.push(index);
      }
    }
  }
  swiper.__preventObserver__ = true;
  requestAnimationFrame(() => {
    swiper.__preventObserver__ = false;
  });
  const isCardsWithFewSlides =
    swiper.params.effect === 'cards' && slides.length < slidesPerView + loopedSlides * 2;
  if (isCardsWithFewSlides) {
    if (appendSlidesIndexes.includes(activeSlideIndex)) {
      appendSlidesIndexes.splice(appendSlidesIndexes.indexOf(activeSlideIndex), 1);
    }
    if (prependSlidesIndexes.includes(activeSlideIndex)) {
      prependSlidesIndexes.splice(prependSlidesIndexes.indexOf(activeSlideIndex), 1);
    }
  }

  // A whole round of moves leaves the order as it was: skip it, so the clicked slide stays put (#8095)
  const wholeRounds = (indexes: number[]): number =>
    gridEnabled || isCardsWithFewSlides ? 0 : Math.floor(indexes.length / cols) * cols;
  if (isPrev) {
    prependSlidesIndexes.slice(wholeRounds(prependSlidesIndexes)).forEach((index) => {
      const slideEl = slides[index] as LoopSlideEl;
      slideEl.swiperLoopMoveDOM = true;
      slidesEl.prepend(slideEl);
      slideEl.swiperLoopMoveDOM = false;
    });
  }
  if (isNext) {
    appendSlidesIndexes.slice(wholeRounds(appendSlidesIndexes)).forEach((index) => {
      const slideEl = slides[index] as LoopSlideEl;
      slideEl.swiperLoopMoveDOM = true;
      slidesEl.append(slideEl);
      slideEl.swiperLoopMoveDOM = false;
    });
  }

  swiper.recalcSlides();
  // Measure reordered slides without the shift: offsetLeft rounds fractional pixels.
  const movedOffsetSlide = swiper.loopOffsetSlide && swiper.loopOffsetSlide.el !== swiper.slides[0];
  if (movedOffsetSlide) resetLoopOffset(swiper);
  if (params.slidesPerView === 'auto') {
    swiper.updateSlides();
  } else if (
    gridEnabled &&
    ((prependSlidesIndexes.length > 0 && isPrev) || (appendSlidesIndexes.length > 0 && isNext))
  ) {
    swiper.slides.forEach((slide, slideIndex) => {
      swiper.grid.updateSlide(slideIndex, slide, swiper.slides);
    });
  }
  if (params.watchSlidesProgress) {
    swiper.updateSlidesOffset();
  }
  if (slideTo) {
    if (prependSlidesIndexes.length > 0 && isPrev) {
      if (typeof slideRealIndex === 'undefined') {
        const currentSlideTranslate = swiper.slidesGrid[activeIndex]!;
        const newSlideTranslate = swiper.slidesGrid[activeIndex + slidesPrepended]!;
        const diff = newSlideTranslate - currentSlideTranslate;
        if (byMousewheel) {
          swiper.setTranslate(swiper.translate - diff);
        } else {
          swiper.slideTo(activeIndex + Math.ceil(slidesPrepended), 0, false, true);
          if (setTranslate) {
            swiper.touchEventsData.startTranslate =
              (swiper.touchEventsData.startTranslate as number) - diff;
            swiper.touchEventsData.currentTranslate =
              (swiper.touchEventsData.currentTranslate as number) - diff;
          }
        }
      } else {
        if (setTranslate) {
          const shift = gridEnabled
            ? prependSlidesIndexes.length / params.grid!.rows!
            : prependSlidesIndexes.length;
          swiper.slideTo(swiper.activeIndex + shift, 0, false, true);
          swiper.touchEventsData.currentTranslate = swiper.translate;
        }
      }
    } else if (appendSlidesIndexes.length > 0 && isNext) {
      if (typeof slideRealIndex === 'undefined') {
        const currentSlideTranslate = swiper.slidesGrid[activeIndex]!;
        const newSlideTranslate = swiper.slidesGrid[activeIndex - slidesAppended]!;
        const diff = newSlideTranslate - currentSlideTranslate;
        if (byMousewheel) {
          swiper.setTranslate(swiper.translate - diff);
        } else {
          swiper.slideTo(activeIndex - slidesAppended, 0, false, true);
          if (setTranslate) {
            swiper.touchEventsData.startTranslate =
              (swiper.touchEventsData.startTranslate as number) - diff;
            swiper.touchEventsData.currentTranslate =
              (swiper.touchEventsData.currentTranslate as number) - diff;
          }
        }
      } else {
        const shift = gridEnabled
          ? appendSlidesIndexes.length / params.grid!.rows!
          : appendSlidesIndexes.length;
        swiper.slideTo(swiper.activeIndex - shift, 0, false, true);
      }
    }
  }

  swiper.allowSlidePrev = allowSlidePrev;
  swiper.allowSlideNext = allowSlideNext;

  if (movedOffsetSlide && !swiper.loopOffsetSlide) {
    updateLoopOffset(swiper);
    if (params.watchSlidesProgress) {
      swiper.updateSlidesProgress(swiper.rtlTranslate ? -swiper.translate : swiper.translate);
    }
  }

  const controlled = swiper.controller?.control;
  if (controlled && !byController) {
    const loopParams = {
      slideRealIndex,
      direction,
      setTranslate,
      activeSlideIndex,
      byController: true,
    };
    if (Array.isArray(controlled)) {
      controlled.forEach((c: Swiper) => {
        if (!c.destroyed && c.params.loop)
          c.loopFix({
            ...loopParams,
            slideTo: c.params.slidesPerView === params.slidesPerView ? slideTo : false,
          });
      });
    } else if (
      controlled instanceof (swiper.constructor as typeof Swiper) &&
      controlled.params.loop
    ) {
      controlled.loopFix({
        ...loopParams,
        slideTo: controlled.params.slidesPerView === params.slidesPerView ? slideTo : false,
      });
    }
  }

  swiper.__loopFixInProgress__ = false;
  swiper.emit('loopFix');
}
