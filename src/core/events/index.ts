import type { Swiper } from '../core';
import onClick from './onClick';
import onDocumentTouchStart from './onDocumentTouchStart';
import onLoad from './onLoad';
import onResize from './onResize';
import onScroll from './onScroll';
import onTouchEnd from './onTouchEnd';
import onTouchMove from './onTouchMove';
import onTouchStart from './onTouchStart';

const events = (swiper: Swiper, method: 'on' | 'off'): void => {
  const { params, el, wrapperEl, device, eventsDocument } = swiper;
  const capture = !!params.nested;
  const domMethod: 'addEventListener' | 'removeEventListener' =
    method === 'on' ? 'addEventListener' : 'removeEventListener';
  const swiperMethod = method;
  // No document: the slider was mounted but not initialized, so it has no listeners.
  if (!el || typeof el === 'string' || !eventsDocument) return;

  // Touch Events
  eventsDocument[domMethod]('touchstart', swiper.onDocumentTouchStart as EventListener, {
    passive: false,
    capture,
  });
  el[domMethod]('touchstart', swiper.onTouchStart as EventListener, { passive: false });
  el[domMethod]('pointerdown', swiper.onTouchStart as EventListener, { passive: false });
  eventsDocument[domMethod]('touchmove', swiper.onTouchMove as EventListener, {
    passive: false,
    capture,
  });
  eventsDocument[domMethod]('pointermove', swiper.onTouchMove as EventListener, {
    passive: false,
    capture,
  });
  eventsDocument[domMethod]('touchend', swiper.onTouchEnd as EventListener, { passive: true });
  eventsDocument[domMethod]('pointerup', swiper.onTouchEnd as EventListener, { passive: true });
  eventsDocument[domMethod]('pointercancel', swiper.onTouchEnd as EventListener, { passive: true });
  eventsDocument[domMethod]('touchcancel', swiper.onTouchEnd as EventListener, { passive: true });
  eventsDocument[domMethod]('pointerout', swiper.onTouchEnd as EventListener, { passive: true });
  eventsDocument[domMethod]('pointerleave', swiper.onTouchEnd as EventListener, { passive: true });
  eventsDocument[domMethod]('contextmenu', swiper.onTouchEnd as EventListener, { passive: true });

  // Prevent Links Clicks
  if (params.preventClicks || params.preventClicksPropagation) {
    el[domMethod]('click', swiper.onClick as EventListener, true);
  }
  if (params.cssMode) {
    wrapperEl[domMethod]('scroll', swiper.onScroll);
  }

  // Resize handler
  const subscribe = (events: string): void => {
    swiper[swiperMethod](events, onResize, true);
  };
  if (params.updateOnWindowResize) {
    subscribe(
      device.ios || device.android
        ? 'resize orientationchange observerUpdate'
        : 'resize observerUpdate',
    );
  } else {
    subscribe('observerUpdate');
  }

  // Images loader
  if (params.lazyPreload) {
    el[domMethod]('load', swiper.onLoad as EventListener, { capture: true });
    el[domMethod]('error', swiper.onLoad as EventListener, { capture: true });
  }
};

function attachEvents(this: Swiper): void {
  const swiper = this;
  const { params } = swiper;

  // Keep the document for detachEvents: the element can be in another one by then.
  swiper.eventsDocument = swiper.el.ownerDocument;

  swiper.onTouchStart = onTouchStart.bind(swiper);
  swiper.onTouchMove = onTouchMove.bind(swiper);
  swiper.onTouchEnd = onTouchEnd.bind(swiper);
  swiper.onDocumentTouchStart = onDocumentTouchStart.bind(swiper);

  if (params.cssMode) {
    swiper.onScroll = onScroll.bind(swiper);
  }

  swiper.onClick = onClick.bind(swiper);
  swiper.onLoad = onLoad.bind(swiper);

  events(swiper, 'on');
}

function detachEvents(this: Swiper): void {
  const swiper = this;
  events(swiper, 'off');
}

export default {
  attachEvents,
  detachEvents,
};
