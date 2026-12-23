/** Index a list by id. Has no prototype, so an id like "constructor" from a tampered link finds nothing. */
export function byId<T extends { id: string }>(list: T[]): Record<string, T> {
  const map = Object.create(null) as Record<string, T>;
  for (const x of list) map[x.id] = x;
  return map;
}
