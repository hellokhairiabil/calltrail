/** Strong ease-out: movement starts at once, which is what makes an interface feel responsive. */
export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

const query = (): MediaQueryList | undefined =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;

/** True when the user asked the system for less motion. Read at use time so a changed setting applies at once. */
export function prefersReducedMotion(): boolean {
  return query()?.matches ?? false;
}
