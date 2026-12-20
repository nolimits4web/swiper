import type { Swiper } from '../core';

export function supportsLoopOffset(swiper: Swiper): boolean {
  const { params, slides, slidesGrid } = swiper;
  return (
    !!params.loop &&
    params.slidesPerView === 1 &&
    params.slidesPerGroup === 1 &&
    !params.centeredSlides &&
    !params.virtualTranslate &&
    !(params.grid && params.grid.rows! > 1) &&
    !params.cssMode &&
    !params.virtual?.enabled &&
    params.effect === 'slide' &&
    slides.length >= 3 &&
    typeof slides[0]!.animate === 'function' &&
    slides[0]!.hasAttribute('data-swiper-slide-index') &&
    slidesGrid.length === slides.length
  );
}

// A trailing offset can expose another slide beyond slidesPerView (#8308).
export function getLoopOffset(swiper: Swiper, translate: number): number {
  const { loopOffsetDistance: distance, slidesSizesGrid } = swiper;
  if (!distance || distance < 0 || !supportsLoopOffset(swiper)) return 0;
  if (translate + slidesSizesGrid[0]! > 0 || translate + distance >= swiper.size) return 0;
  return swiper.rtlTranslate ? -distance : distance;
}

function cancelLoopOffsetFrame(swiper: Swiper): void {
  if (typeof swiper.loopOffsetFrame === 'undefined') return;
  cancelAnimationFrame(swiper.loopOffsetFrame);
  swiper.loopOffsetFrame = undefined;
}

export function resetLoopOffset(swiper: Swiper): void {
  cancelLoopOffsetFrame(swiper);
  const { loopOffsetSlide } = swiper;
  if (!loopOffsetSlide) return;
  loopOffsetSlide.animation.cancel();
  swiper.loopOffsetSlide = undefined;
}

const isMoving = (animation: Animation) =>
  'transitionProperty' in animation &&
  animation.transitionProperty === 'transform' &&
  animation.playState === 'running';

export function updateLoopOffset(swiper: Swiper, moving = false): void {
  cancelLoopOffsetFrame(swiper);
  if (!swiper.loopOffsetDistance && !swiper.loopOffsetSlide) return;

  const { slides, rtlTranslate, translate, wrapperEl } = swiper;
  const first = slides[0];
  if (swiper.loopOffsetSlide && swiper.loopOffsetSlide.el !== first) resetLoopOffset(swiper);
  const applied = swiper.loopOffsetSlide;
  const offset = getLoopOffset(swiper, rtlTranslate ? -translate : translate);
  if (!offset && !applied) return;

  // A slide can still be visible on the opposite side when a transition starts.
  if (moving && !!offset !== !!applied && parseFloat(wrapperEl.style.transitionDuration)) {
    const check = () => {
      if (swiper.destroyed) return;
      const current = swiper.getTranslate();
      const visible = offset
        ? current + swiper.slidesSizesGrid[0]! > 0
        : !!getLoopOffset(swiper, current);
      if (visible && wrapperEl.getAnimations?.().some(isMoving)) {
        swiper.loopOffsetFrame = requestAnimationFrame(check);
      } else {
        updateLoopOffset(swiper);
      }
    };
    swiper.loopOffsetFrame = requestAnimationFrame(check);
    return;
  }

  const horizontal = swiper.isHorizontal();
  if (applied?.offset === offset && applied.horizontal === horizontal) return;
  resetLoopOffset(swiper);
  if (!offset || !first) return;

  // Use a constant keyframe so the slide's own CSS transitions cannot animate the jump.
  const side = horizontal ? (rtlTranslate ? 'right' : 'left') : 'top';
  const frame = { [side]: `${Math.abs(offset)}px` };
  const animation = first.animate([frame, frame], { fill: 'both' });
  swiper.loopOffsetSlide = { el: first, offset, horizontal, animation };
}
