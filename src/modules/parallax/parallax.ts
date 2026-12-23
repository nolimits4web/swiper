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
  // Set by the Grid module
  column?: number;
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

  // Slides of a group move together, so with slidesPerGroup the progress of a slide is the
  // distance (in groups) from the slider position to the group of the slide
  const getGroupProgress = (slideEl: ParallaxSlide, slideIndex: number): number => {
    const { params, progress, snapGrid, slidesGrid, virtual } = swiper;
    const lastSnapIndex = snapGrid.length - 1;
    const lastSnap = snapGrid[lastSnapIndex]!;

    // Index of the slide in slidesGrid
    let index = slideIndex;
    if (params.grid && params.grid.rows! > 1) {
      index = slideEl.column ?? slideIndex;
    } else if (params.virtual?.enabled && virtual) {
      index += virtual.from + (params.loop ? (virtual.slidesBefore ?? 0) : 0);
    }

    // Slides after the last snap have no snap of their own, they are shown by the last one
    const skip = Math.min(params.slidesPerGroupSkip!, index);
    let group = skip + Math.floor((index - skip) / params.slidesPerGroup!);
    if (!params.loop) group = Math.min(group, lastSnapIndex);
    // When the last group is not full, the last snap also shows slides of the previous group
    const lastGroup = slidesGrid[index]! >= lastSnap - 1 ? Math.max(group, lastSnapIndex) : group;

    // Slider position in groups, steps between snaps can be different
    const position = snapGrid[0]! + progress * (lastSnap - snapGrid[0]!);
    let snapIndex = 0;
    while (snapIndex < lastSnapIndex - 1 && position >= snapGrid[snapIndex + 1]!) snapIndex += 1;
    const snap = snapGrid[snapIndex]!;
    const activeGroup = snapIndex + ((position - snap) / (snapGrid[snapIndex + 1]! - snap) || 0);

    return activeGroup - Math.min(Math.max(activeGroup, group), lastGroup);
  };

  const setTranslate = (): void => {
    const { el, slides, progress, params } = swiper;
    const elements = elementChildren(el, elementsSelector);
    if (swiper.isElement) {
      elements.push(...elementChildren(swiper.hostEl, elementsSelector));
    }
    elements.forEach((subEl) => {
      setTransform(subEl as HTMLElement, progress);
    });

    slides.forEach((slideEl, slideIndex) => {
      let slideProgress = (slideEl as ParallaxSlide).progress ?? 0;
      if (params.slidesPerGroup! > 1 && params.slidesPerView !== 'auto') {
        slideProgress = getGroupProgress(slideEl, slideIndex);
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
