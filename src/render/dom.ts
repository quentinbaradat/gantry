/** Element lookup helpers (the legacy `$` and `$$`). */

/** First element matching the selector, or null. */
export const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document): E | null =>
  r.querySelector<E>(s);

/** All elements matching the selector, as an array. */
export const $$ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document): E[] => [
  ...r.querySelectorAll<E>(s),
];
