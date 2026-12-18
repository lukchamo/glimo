import { motionPaused } from '@glimo/glim';

/** No motion wanted: the system asks for reduced motion, or the page-wide switch is off. */
export const motionOff = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || motionPaused();
