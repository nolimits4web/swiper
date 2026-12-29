import type { Swiper, SwiperModule } from '../../core';

const Resize: SwiperModule = ({ swiper, on, emit }) => {
  let observer: ResizeObserver | null = null;
  let animationFrame: number | null = null;

  const resizeHandler = (): void => {
    if (!swiper || swiper.destroyed || !swiper.initialized) return;
    emit('beforeResize');
    emit('resize');
  };

  const createObserver = (): void => {
    if (!swiper || swiper.destroyed || !swiper.initialized) return;
    // Entry sizes come from the layout before the rAF, while onResize() stores the live size in
    // swiper.width/height. Comparing entries against swiper.width therefore skipped every other
    // frame of a continuous resize, painting those frames with a stale translate (#8230), so
    // compare against the last handled entry size instead.
    let observedWidth = (swiper as Swiper).width;
    let observedHeight = (swiper as Swiper).height;
    observer = new ResizeObserver((entries) => {
      animationFrame = window.requestAnimationFrame(() => {
        let newWidth = observedWidth;
        let newHeight = observedHeight;
        entries.forEach(({ contentBoxSize, contentRect, target }) => {
          if (target && target !== swiper.el) return;
          // Older Safari (≤15) exposed `contentBoxSize` as a single object instead of an array.
          const box = Array.isArray(contentBoxSize)
            ? contentBoxSize[0]
            : (contentBoxSize as unknown as ResizeObserverSize);
          newWidth = contentRect ? contentRect.width : box.inlineSize;
          newHeight = contentRect ? contentRect.height : box.blockSize;
        });
        if (newWidth !== observedWidth || newHeight !== observedHeight) {
          observedWidth = newWidth;
          observedHeight = newHeight;
          resizeHandler();
        }
      });
    });
    observer.observe(swiper.el);
  };

  const removeObserver = (): void => {
    if (animationFrame) {
      window.cancelAnimationFrame(animationFrame);
    }
    if (observer && observer.unobserve && swiper.el) {
      observer.unobserve(swiper.el);
      observer = null;
    }
  };

  const orientationChangeHandler = (): void => {
    if (!swiper || swiper.destroyed || !swiper.initialized) return;
    emit('orientationchange');
  };

  // With autoHeight the wrapper has a height in px, so the observed container stays as is when only
  // the slide content changes with the viewport: e.g. content in dvh units when the mobile browser
  // shows or hides its URL bar (#7863)
  let windowHeight = 0;
  const windowHeightHandler = (): void => {
    if (!swiper || swiper.destroyed || !swiper.initialized) return;
    if (window.innerHeight === windowHeight) return;
    windowHeight = window.innerHeight;
    const { autoHeight, updateOnWindowResize } = swiper.params;
    // The slides of a hidden slider have no height, and the observer reports when it is shown
    if (!autoHeight || !updateOnWindowResize || swiper.el.offsetWidth === 0) return;
    swiper.updateAutoHeight();
  };

  on('init', () => {
    if (swiper.params.resizeObserver && typeof window.ResizeObserver !== 'undefined') {
      createObserver();
      windowHeight = window.innerHeight;
      window.addEventListener('resize', windowHeightHandler);
      return;
    }
    window.addEventListener('resize', resizeHandler);
    window.addEventListener('orientationchange', orientationChangeHandler);
  });

  on('destroy', () => {
    removeObserver();
    window.removeEventListener('resize', resizeHandler);
    window.removeEventListener('resize', windowHeightHandler);
    window.removeEventListener('orientationchange', orientationChangeHandler);
  });
};

export default Resize;
