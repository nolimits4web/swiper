import { processLazyPreloader } from '../../shared/process-lazy-preloader';
import type { Swiper } from '../core';

export default function onLoad(this: Swiper, e: Event): void {
  const swiper = this;
  if (swiper.destroyed) return;
  processLazyPreloader(swiper, e.target as HTMLImageElement);
  if (
    e.type === 'error' ||
    swiper.params.cssMode ||
    (swiper.params.slidesPerView !== 'auto' && !swiper.params.autoHeight)
  ) {
    return;
  }
  // Several images can load before the next paint. Measure the slides only once.
  if (swiper.__loadUpdateFrame__ !== undefined) return;
  swiper.__loadUpdateFrame__ = window.requestAnimationFrame(() => {
    swiper.__loadUpdateFrame__ = undefined;
    swiper.update();
  });
}
