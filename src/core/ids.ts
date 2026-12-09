/** Id generation, injected wherever new tasks, dependencies or markers are made. */

export type NewId = (prefix: string) => string;

/**
 * Ids like `t` + time in base 36 + a sequence number in base 36: unique within a
 * session and very unlikely to collide with ids made in another session.
 */
export function createIdGenerator(now: () => number = Date.now): NewId {
  let seq = 0;
  return (p) => `${p}${now().toString(36)}${(++seq).toString(36)}`;
}
