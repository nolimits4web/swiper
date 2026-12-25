import { elementStyle, getComputedStyle } from '../../shared/utils';
import type { Swiper } from '../core';

// Far taller than a container that has a height or a max-height of its own.
const PROBE_HEIGHT = 99999;

function isSizedBySlides(swiper: Swiper): boolean {
  const { params, el, wrapperEl } = swiper;
  if (
    !params.autoHeight ||
    swiper.isHorizontal() ||
    params.effect !== 'slide' ||
    params.cssMode ||
    params.freeMode?.enabled ||
    params.centeredSlides ||
    params.slidesOffsetBefore ||
    params.slidesOffsetAfter ||
    params.virtual?.enabled ||
    params.grid?.rows! > 1 ||
    String(params.spaceBetween).includes('%') ||
    (typeof params.height !== 'undefined' && params.height !== null)
  ) {
    return false;
  }
  // Does the container grow with the wrapper? Asked with min-height, as changing the height would
  // start a transition.
  const { minHeight } = wrapperEl.style;
  wrapperEl.style.minHeight = `${PROBE_HEIGHT}px`;
  const grows = el.clientHeight > PROBE_HEIGHT / 2;
  wrapperEl.style.minHeight = minHeight;
  return grows;
}

function measureSize(swiper: Swiper): { width: number; height: number } | null {
  let width: number;
  let height: number;
  const el = swiper.el;
  if (typeof swiper.params.width !== 'undefined' && swiper.params.width !== null) {
    width = swiper.params.width;
  } else {
    width = el.clientWidth;
  }
  if (typeof swiper.params.height !== 'undefined' && swiper.params.height !== null) {
    height = swiper.params.height;
  } else {
    height = el.clientHeight;
  }
  if (width === 0 && swiper.isHorizontal()) return null;
  // Sized by its slides, the container has no height while the active one is still empty (an image
  // that loads later). That is a size to work with, unless all of them are.
  const hasSlideWithHeight = () =>
    [...swiper.slidesEl.children].some((slideEl) => (slideEl as HTMLElement).offsetHeight > 0);
  if (height === 0 && swiper.isVertical() && !(swiper._sizedBySlides && hasSlideWithHeight())) {
    return null;
  }

  // Subtract paddings
  width =
    width -
    parseInt(elementStyle(el, 'padding-left') || '0', 10) -
    parseInt(elementStyle(el, 'padding-right') || '0', 10);
  height =
    height -
    parseInt(elementStyle(el, 'padding-top') || '0', 10) -
    parseInt(elementStyle(el, 'padding-bottom') || '0', 10);

  if (Number.isNaN(width)) width = 0;
  if (Number.isNaN(height)) height = 0;

  return { width, height };
}

// The container's content box along the slider - the only box the ResizeObserver watches - to the
// fraction of a pixel: clientWidth also counts the padding and rounds, and measureSize() drops the
// fractions of the paddings it subtracts.
function contentBoxSize(swiper: Swiper): number {
  const style = getComputedStyle(swiper.el);
  const [size, start, end] = swiper.isHorizontal()
    ? ['width', 'left', 'right']
    : ['height', 'top', 'bottom'];
  let value = parseFloat(style.getPropertyValue(size));
  if (style.getPropertyValue('box-sizing') === 'border-box') {
    for (const side of [start, end]) {
      value -=
        parseFloat(style.getPropertyValue(`padding-${side}`) || '0') +
        parseFloat(style.getPropertyValue(`border-${side}-width`) || '0');
    }
  }
  return Number.isNaN(value) ? 0 : value;
}

// Whether the container changed size along the slider since updateSize(), with the ResizeObserver
// still to hand the change to onResize() on the next animation frame. Only a change of the content
// box is handed on, so that is what is compared: a padding change alone is followed by no onResize().
// With a tolerance: the width less the paddings is float arithmetic (1055.36 - 20 - 20 is not
// 1015.36), and a mismatch while the content box stays would ignore every scroll until a touch.
// Still pending when nothing was stored yet: the difference is NaN.
export function isResizePending(swiper: Swiper): boolean {
  const { params } = swiper;
  return (
    !!params.updateOnWindowResize &&
    !!params.resizeObserver &&
    typeof window.ResizeObserver !== 'undefined' &&
    !(Math.abs(contentBoxSize(swiper) - (swiper._contentBoxSize as number)) < 0.01)
  );
}

export default function updateSize(this: Swiper): void {
  const swiper = this;
  swiper._sizedBySlides = isSizedBySlides(swiper);
  if (swiper._sizedBySlides && swiper._hasSlideHeights) {
    swiper._hasSlideHeights = false;
    swiper.slides.forEach((slideEl) => {
      slideEl.style.height = '';
    });
  }
  const measured = measureSize(swiper);
  if (!measured) return;
  const { width, height } = measured;

  Object.assign(swiper, {
    width,
    height,
    size: swiper.isHorizontal() ? width : height,
    _contentBoxSize: contentBoxSize(swiper),
  });
}
