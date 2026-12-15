import type { Node } from "../bindings/github.com/lagzap/zap/data";
import { nodeCityGroupKey } from "../composables/useNodeLocationLabel";

const COUNTRY = 2;
const CITY = 3;
const NODE = 4;

type Picks = { mode?: number; cities?: string[]; countries?: string[]; node_id?: string | null };

/** What a profile picked that is no longer in the server list: a server, a
 * city or a country. Empty while the list is still loading. */
export function removedPicks(state: Picks | undefined, nodes: Record<string, Node>): string[] {
  const list = Object.values(nodes);
  if (!state || list.length === 0) return [];
  const known = (id: string) => !!nodes[id] || list.some((n) => n.name === id);
  switch (state.mode) {
    case NODE:
      return state.node_id && !known(state.node_id) ? [state.node_id] : [];
    case CITY: {
      const keys = new Set(list.map(nodeCityGroupKey));
      return (state.cities ?? []).filter((c) => !keys.has(c) && !known(c));
    }
    case COUNTRY:
      return (state.countries ?? []).filter((c) => !list.some((n) => n.country === c));
  }
  return [];
}
