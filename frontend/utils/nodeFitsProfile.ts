import { NodeFlag, type Node, type Profile } from "../bindings/github.com/lagzap/zap/data";
import { ProfileFlag } from "../constants/profile";

/** Whether a server can carry a profile (the plan aside): not in
 * maintenance, in the profile's node groups (allowed), and of a kind its
 * flags ask for. */
export function nodeFitsProfile(node: Node, profile: Profile, allowed: string[] | undefined): boolean {
  // Exclude nodes in maintenance mode - this is the strictest filter, applied first
  if ((node.flags & NodeFlag.NodeFlag_NODE_FLAG_MAINTENANCE) !== 0) {
    return false;
  }
  // Only the relays the profile's node groups allow (their include and
  // exclude rules): a relay left out cannot carry this profile.
  if (allowed && !allowed.includes(node.id)) {
    return false;
  }

  const profileFlags = profile.flags || 0;
  
  // Check which flags the profile has
  const hasGamePacketProfile = (profileFlags & ProfileFlag.GAME_PACKET) !== 0;
  const hasProxyProfile = (profileFlags & ProfileFlag.PROXY) !== 0;
  const hasBypassSanctionsProfile = (profileFlags & ProfileFlag.BYPASS_SANCTIONS) !== 0;
  const hasHighTrafficProfile = (profileFlags & ProfileFlag.HIGH_TRAFFIC) !== 0;
  
  // Check node flags
  const hasRelay = (node.flags & NodeFlag.NodeFlag_NODE_FLAG_RELAY) !== 0;
  const hasCdn = (node.flags & NodeFlag.NodeFlag_NODE_FLAG_CONTENT_DELIVERY) !== 0;
  
  // Filter out edge-only nodes (nodes without RELAY or CDN flags)
  // Edge nodes are just for forwarding proxy and shouldn't be shown in region selection
  if (!hasRelay && !hasCdn) {
    return false; // Edge-only node, don't show
  }
  
  // A CDN server is a relay like any other (no longer for High traffic
  // profiles only). If profile has no special routing flags, show all RELAY nodes
  if (!hasGamePacketProfile && !hasProxyProfile && !hasBypassSanctionsProfile && !hasHighTrafficProfile) {
    return hasRelay; // Show RELAY nodes only
  }
  
  // Check if node matches ANY of the profile's flags (OR logic)
  // If profile has GAME_PACKET, only show nodes with NODE_FLAG_ROUTE_GAME_PACKET AND NODE_FLAG_RELAY
  if (hasGamePacketProfile) {
    const hasGamePacketNode = (node.flags & NodeFlag.NodeFlag_NODE_FLAG_ROUTE_GAME_PACKET) !== 0;
    if (hasGamePacketNode && hasRelay) {
      return true;
    }
  }
  
  // If profile has PROXY, only show nodes with NODE_FLAG_ROUTE_PROXY
  if (hasProxyProfile && (node.flags & NodeFlag.NodeFlag_NODE_FLAG_ROUTE_PROXY) !== 0) {
    return true;
  }
  
  // If profile has BYPASS_SANCTIONS, only show nodes with NODE_FLAG_ROUTE_BYPASS_SANCTIONS
  if (hasBypassSanctionsProfile && (node.flags & NodeFlag.NodeFlag_NODE_FLAG_ROUTE_BYPASS_SANCTIONS) !== 0) {
    return true;
  }
  
  // If profile has HIGH_TRAFFIC, only show nodes with NODE_FLAG_ROUTE_HIGH_TRAFFIC
  // (CDN nodes are already allowed above if profile has HIGH_TRAFFIC)
  if (hasHighTrafficProfile && (node.flags & NodeFlag.NodeFlag_NODE_FLAG_ROUTE_HIGH_TRAFFIC) !== 0) {
    return true;
  }
  
  // If profile has any of these flags but node doesn't match any of them, don't show it
  return false;
}
