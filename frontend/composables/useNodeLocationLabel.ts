import { computed } from "vue";
import type { Node } from "~/bindings/github.com/lagzap/zap/data";

export function formatLocationSuffix(index: number): string {
  const number = index + 1;
  if (number < 100) {
    return String(number).padStart(2, "0");
  }
  return String(number);
}

export function buildNodeLocationLabel(
  city: string,
  index: number,
  totalInCity: number
): string {
  if (totalInCity <= 1) {
    return city;
  }
  return `${city} ${formatLocationSuffix(index)}`;
}

export function nodeCityGroupKey(node: Node): string {
  const city = node.city;
  if (city) {
    return (city.en || Object.values(city)[0] || node.name).toLowerCase();
  }
  return node.name.toLowerCase();
}

export function buildNodeLocationLabelMap(
  nodes: Node[],
  localize: (city: Node["city"]) => string
): Map<string, string> {
  const byCity = new Map<string, Node[]>();

  for (const node of nodes) {
    const key = nodeCityGroupKey(node);
    const list = byCity.get(key) ?? [];
    list.push(node);
    byCity.set(key, list);
  }

  const labelByNodeId = new Map<string, string>();
  for (const cityNodes of byCity.values()) {
    cityNodes.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const cityLabel = localize(cityNodes[0].city);
    cityNodes.forEach((node, index) => {
      labelByNodeId.set(
        node.id,
        buildNodeLocationLabel(cityLabel, index, cityNodes.length)
      );
    });
  }

  return labelByNodeId;
}

export function useNodeLocationLabel() {
  const store = useStore();

  const labelByNodeId = computed(() =>
    buildNodeLocationLabelMap(Object.values(store.nodes), (city) =>
      store.localized(city) as string
    )
  );

  const cityGroupMap = computed(() => {
    const map = new Map<string, Node[]>();
    for (const node of Object.values(store.nodes)) {
      const key = nodeCityGroupKey(node);
      const list = map.get(key) ?? [];
      list.push(node);
      map.set(key, list);
    }
    for (const nodes of map.values()) {
      nodes.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    }
    return map;
  });

  function getLocalizedCityName(node: Node): string {
    return store.localized(node.city) as string;
  }

  function getCityGroupLabel(cityKey: string): string {
    const nodes = cityGroupMap.value.get(cityKey);
    if (!nodes?.length) {
      return 'direct'
    }
    return getLocalizedCityName(nodes[0]);
  }

  function getCityGroupNodes(cityKey: string): Node[] {
    return cityGroupMap.value.get(cityKey) ?? [];
  }

  function cityKeyForNode(nodeOrName: Node | string | null | undefined): string | null {
    if (!nodeOrName) {
      return null;
    }
    const node =
      typeof nodeOrName === "object"
        ? nodeOrName
        : store.nodes[nodeOrName] ??
          Object.values(store.nodes).find((item) => item.name === nodeOrName);
    return node ? nodeCityGroupKey(node) : null;
  }

  const labelByNodeName = computed(() => {
    const map = new Map<string, string>();
    for (const node of Object.values(store.nodes)) {
      const label = labelByNodeId.value.get(node.id);
      if (label) {
        map.set(node.name, label);
      }
    }
    return map;
  });

  const labelByIp = computed(() => {
    const map = new Map<string, string>();
    for (const node of Object.values(store.nodes)) {
      const label = labelByNodeId.value.get(node.id);
      if (!label) {
        continue;
      }
      // An egress shares its host's address: the host names it, the egress only when no host is known.
      const set = (ip: string) => {
        if (!node.egress_slot || !map.has(ip)) {
          map.set(ip, label);
        }
      };
      if (node.ipv4) {
        set(node.ipv4);
      }
      if (node.ipv6) {
        set(node.ipv6);
      }
    }
    return map;
  });

  function getNodeLabel(nodeOrId: Node | string | null | undefined): string {
    if (!nodeOrId) {
      return "-";
    }

    if (typeof nodeOrId === "object") {
      return (
        labelByNodeId.value.get(nodeOrId.id) ??
        (store.localized(nodeOrId.city) as string) ??
        nodeOrId.name
      );
    }

    const byId = labelByNodeId.value.get(nodeOrId);
    if (byId) {
      return byId;
    }

    const node = store.nodes[nodeOrId];
    if (node) {
      return (
        labelByNodeId.value.get(node.id) ??
        (store.localized(node.city) as string) ??
        node.name
      );
    }

    // Never a server ID: an unknown server is just "Server".
    return labelByNodeName.value.get(nodeOrId) ?? "Server";
  }

  /** A server by its city and its place among that city's servers, always
   * numbered ("Frankfurt 01", "Frankfurt 02"): two servers in one city never
   * share a number, even when their names end in the same digits. */
  function getNodeNumberedLabel(node: Node): string {
    const city = getLocalizedCityName(node) || node.name || "";
    const nodes = cityGroupMap.value.get(nodeCityGroupKey(node)) ?? [];
    const index = nodes.findIndex((item) => item.id === node.id);
    return `${city} ${formatLocationSuffix(index < 0 ? 0 : index)}`;
  }

  function getNodeLabelByIp(ip: string | null | undefined): string {
    if (!ip) {
      return "Server";
    }
    return labelByIp.value.get(ip) ?? "Server";
  }

  /** A hop's server: by its node when known (a host and its egresses share one IP), else by its IP. */
  function getNodeLabelForHop(hop: { ip?: string | null; node_id?: string | null } | null | undefined): string {
    return (hop?.node_id && labelByNodeId.value.get(hop.node_id)) || getNodeLabelByIp(hop?.ip);
  }

  function getNodeLabelByName(name: string | null | undefined): string {
    if (!name) {
      return "-";
    }
    return getNodeLabel(name);
  }

  return {
    formatLocationSuffix,
    buildNodeLocationLabel,
    labelByNodeId,
    cityGroupMap,
    getLocalizedCityName,
    getCityGroupLabel,
    getCityGroupNodes,
    cityKeyForNode,
    getNodeLabel,
    getNodeNumberedLabel,
    getNodeLabelByIp,
    getNodeLabelForHop,
    getNodeLabelByName,
  };
}
