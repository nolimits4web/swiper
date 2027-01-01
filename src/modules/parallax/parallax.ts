import type { SwiperModule } from '../../core/core';
import { elementChildren } from '../../shared/utils';

export interface ParallaxOptions {
  /**
   * Enable, if you want to use "parallaxed" elements inside of slider
   *
   * @default false
   */
  enabled?: boolean;
}

export interface ParallaxMethods {
  setTranslate?: () => void;
}

export interface ParallaxEvents {}

// All ParallaxOptions fields are optional in the public type, but extendParams
// fills them in at module init time. Use this view internally to access defaults
// without proliferating `!` non-null assertions through the module.
type ParallaxParamsRuntime = Required<ParallaxOptions>;

declare module '../../core/core' {
  interface Swiper {
    parallax?: ParallaxMethods;
  }
  interface SwiperOptions {
    /**
     * Object with parallax parameters or boolean `true` to enable with default settings.
     *
     * @example
     * ```js
     * const swiper = new Swiper('.swiper', {
     *   parallax: true,
     * });
     * ```
     */
    parallax?: ParallaxOptions | boolean;
  }
  interface SwiperParams {
    parallax?: ParallaxOptions;
  }
  interface SwiperEvents extends ParallaxEvents {}
}

// Slides annotated with progress get a runtime numeric field. Slides without
// the annotation read undefined; the runtime treats that as "skip".
interface ParallaxSlide extends HTMLElement {
  progress?: number;
  swiperSlideOffset?: number;
  swiperSlideSize?: number;
}

const Parallax: SwiperModule = ({ swiper, extendParams, on }) => {
  extendParams({
    parallax: {
      enabled: false,
    },
  });

  function getParams(): ParallaxParamsRuntime {
    return swiper.params.parallax as ParallaxParamsRuntime;
  }

  const elementsSelector =
    '[data-swiper-parallax], [data-swiper-parallax-x], [data-swiper-parallax-y], [data-swiper-parallax-opacity], [data-swiper-parallax-scale]';

  const setTransform = (el: HTMLElement, progress: number): void => {
    const { rtl } = swiper;

    const rtlFactor = rtl ? -1 : 1;

    const p = el.getAttribute('data-swiper-parallax') || '0';
    let x = el.getAttribute('data-swiper-parallax-x');
    let y = el.getAttribute('data-swiper-parallax-y');
    const scale = el.getAttribute('data-swiper-parallax-scale');
    const opacity = el.getAttribute('data-swiper-parallax-opacity');
    const rotate = el.getAttribute('data-swiper-parallax-rotate');

    if (x || y) {
      x = x || '0';
      y = y || '0';
    } else if (swiper.isHorizontal()) {
      x = p;
      y = '0';
    } else {
      y = p;
      x = '0';
    }

    if (x.indexOf('%') >= 0) {
      x = `${parseInt(x, 10) * progress * rtlFactor}%`;
    } else {
      x = `${Number(x) * progress * rtlFactor}px`;
    }
    if (y.indexOf('%') >= 0) {
      y = `${parseInt(y, 10) * progress}%`;
    } else {
      y = `${Number(y) * progress}px`;
    }

    if (typeof opacity !== 'undefined' && opacity !== null) {
      const opacityNum = Number(opacity);
      const currentOpacity = opacityNum - (opacityNum - 1) * (1 - Math.abs(progress));
      el.style.opacity = String(currentOpacity);
    }
    let transform = `translate3d(${x}, ${y}, 0px)`;
    if (typeof scale !== 'undefined' && scale !== null) {
      const scaleNum = Number(scale);
      const currentScale = scaleNum - (scaleNum - 1) * (1 - Math.abs(progress));
      transform += ` scale(${currentScale})`;
    }
    if (rotate && typeof rotate !== 'undefined' && rotate !== null) {
      const currentRotate = Number(rotate) * progress * -1;
      transform += ` rotate(${currentRotate}deg)`;
    }
    el.style.transform = transform;
  };

  // Same visibility test as updateSlidesProgress, evaluated at an arbitrary translate.
  const getSlideGeometry = (
    slideEl: ParallaxSlide,
    translate: number,
  ): { slideAfter: number; visible: boolean } => {
    const { params, slides, rtlTranslate: rtl, size } = swiper;
    let offsetCenter = -translate;
    if (rtl) offsetCenter = translate;

    let slideOffset = slideEl.swiperSlideOffset ?? 0;
    if (params.cssMode && params.centeredSlides) {
      slideOffset -= (slides[0] as ParallaxSlide | undefined)?.swiperSlideOffset ?? 0;
    }

    const slideSize = slideEl.swiperSlideSize ?? 0;
    const slideBefore = -(offsetCenter - slideOffset);
    const slideAfter = slideBefore + slideSize;
    const visible =
      (slideBefore >= 0 && slideBefore < size - 1) ||
      (slideAfter > 1 && slideAfter <= size) ||
      (slideBefore <= 0 && slideAfter >= size);
    return { slideAfter, visible };
  };

  // With slidesPerGroup, every slide that is on screen at a snap stays at rest.
  // Between snaps, progress moves from the previous snap to the next one.
  const getGroupedSlideProgress = (slideEl: ParallaxSlide): number => {
    const { snapGrid, translate, rtlTranslate: rtl } = swiper;
    if (!snapGrid.length || typeof slideEl.swiperSlideOffset === 'undefined') {
      return slideEl.progress ?? 0;
    }

    // updateSlidesProgress and snapGrid use the unflipped translate: RTL keeps
    // swiper.translate positive, while the snap math stays negative.
    const current = rtl ? -translate : translate;
    const snapTranslate = (snap: number): number => -snap;
    const restProgress = (snap: number): number => {
      const { slideAfter, visible } = getSlideGeometry(slideEl, snapTranslate(snap));
      if (visible) return 0;
      // A slide that has already passed sits behind the current view.
      if (slideAfter <= 1) return rtl ? -1 : 1;
      return rtl ? 1 : -1;
    };

    let index = 0;
    while (index < snapGrid.length - 1) {
      const start = snapTranslate(snapGrid[index]!);
      const end = snapTranslate(snapGrid[index + 1]!);
      const min = Math.min(start, end);
      const max = Math.max(start, end);
      if (current >= min - 0.5 && current <= max + 0.5) break;
      if (current >= end - 0.5) break;
      index += 1;
    }

    if (index >= snapGrid.length - 1) {
      return restProgress(snapGrid[snapGrid.length - 1]!);
    }

    const start = snapTranslate(snapGrid[index]!);
    const end = snapTranslate(snapGrid[index + 1]!);
    const span = end - start;
    const fraction = span === 0 ? 0 : (current - start) / span;
    const clamped = Math.min(Math.max(fraction, 0), 1);
    const from = restProgress(snapGrid[index]!);
    const to = restProgress(snapGrid[index + 1]!);
    return from + (to - from) * clamped;
  };

  const setTranslate = (): void => {
    const { el, slides, progress } = swiper;
    const elements = elementChildren(el, elementsSelector);
    if (swiper.isElement) {
      elements.push(...elementChildren(swiper.hostEl, elementsSelector));
    }
    elements.forEach((subEl) => {
      setTransform(subEl as HTMLElement, progress);
    });

    slides.forEach((slideEl) => {
      const slide = slideEl as ParallaxSlide;
      let slideProgress = slide.progress ?? 0;
      const slidesPerGroup = swiper.params.slidesPerGroup ?? 1;
      if (slidesPerGroup > 1 && swiper.params.slidesPerView !== 'auto') {
        slideProgress = getGroupedSlideProgress(slide);
      }
      slideProgress = Math.min(Math.max(slideProgress, -1), 1);
      slideEl
        .querySelectorAll<HTMLElement>(`${elementsSelector}, [data-swiper-parallax-rotate]`)
        .forEach((subEl) => {
          setTransform(subEl, slideProgress);
        });
    });
  };

  const setTransition = (duration: number = swiper.params.speed ?? 300): void => {
    const { el, hostEl } = swiper;
    const elements = [...el.querySelectorAll<HTMLElement>(elementsSelector)];
    if (swiper.isElement) {
      elements.push(...hostEl.querySelectorAll<HTMLElement>(elementsSelector));
    }
    elements.forEach((parallaxEl) => {
      const attr = parallaxEl.getAttribute('data-swiper-parallax-duration');
      let parallaxDuration = (attr ? parseInt(attr, 10) : 0) || duration;
      if (duration === 0) parallaxDuration = 0;
      parallaxEl.style.transitionDuration = `${parallaxDuration}ms`;
    });
  };

  on('beforeInit', () => {
    if (!getParams().enabled) return;
    swiper.params.watchSlidesProgress = true;
    swiper.originalParams.watchSlidesProgress = true;
  });
  on('init', () => {
    if (!getParams().enabled) return;
    setTranslate();
  });
  on('setTranslate', () => {
    if (!getParams().enabled) return;
    setTranslate();
  });
  on('setTransition', (_swiper, duration) => {
    if (!getParams().enabled) return;
    setTransition(duration);
  });
};

export default Parallax;
