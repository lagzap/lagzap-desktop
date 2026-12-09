/** Orders items by where their keys stood last time, so a list whose items
 * stay the same keeps its order. Items seen before keep their old order;
 * new ones follow in the order given. Returns the items and the order to
 * pass next time. */
export function stableOrder<T>(items: T[], keyOf: (item: T) => string, previous: string[]): { items: T[]; order: string[] } {
  const at = new Map(previous.map((key, i) => [key, i]));
  const known = items.filter((item) => at.has(keyOf(item)));
  known.sort((a, b) => at.get(keyOf(a))! - at.get(keyOf(b))!);
  const fresh = items.filter((item) => !at.has(keyOf(item)));
  const out = [...known, ...fresh];
  return { items: out, order: out.map(keyOf) };
}
