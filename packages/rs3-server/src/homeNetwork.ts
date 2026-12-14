import dgram from "node:dgram";
import { BlockList, isIPv4 } from "node:net";
import type { NetworkInterfaceInfo } from "node:os";

const PRIVATE = new BlockList();
PRIVATE.addSubnet("10.0.0.0", 8); PRIVATE.addSubnet("172.16.0.0", 12); PRIVATE.addSubnet("192.168.0.0", 16);

export interface HomeNetwork { address: string; /** whether an address is in the home network, or this computer */ includes(address: string): boolean }

/**
 * Picks this computer's one address in the home network: `wanted` (RS3_HOME_ADDRESS), or else the one that traffic to
 * the internet leaves from. Others belong to virtual machines, containers and VPNs, which have no business here.
 * Addresses that are not private ones, such as those of Tailscale, are refused.
 */
export function homeNetwork(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>, outgoing: string | null, wanted?: string): HomeNetwork {
  const own = Object.entries(interfaces).flatMap(([adapter, infos]) => (infos ?? []).filter((i) => isIPv4(i.address) && PRIVATE.check(i.address)).map((i) => ({ ...i, adapter })));
  const home = own.find((i) => i.address === (wanted ?? outgoing));
  if (!home?.cidr) {
    const why = wanted ? `RS3_HOME_ADDRESS is ${wanted}, which is not a home address of this computer.` : "Can't tell which address of this computer is the one at home (is a VPN on?). Set RS3_HOME_ADDRESS to it.";
    throw new Error(`${why} It has: ${own.map((i) => `${i.address} (${i.adapter})`).join(", ") || "none"}.`);
  }
  const inside = new BlockList();
  inside.addSubnet(home.address, Number(home.cidr.split("/")[1]));
  inside.addSubnet("127.0.0.0", 8);
  return { address: home.address, includes: (address) => isIPv4(address) && inside.check(address) };
}

/** The address from which traffic to the internet would leave. Asks the routing table only: nothing is sent. */
export const outgoingAddress = () => new Promise<string | null>((resolve) => {
  const socket = dgram.createSocket("udp4"), done = (address: string | null) => { socket.close(); resolve(address); };
  socket.once("error", () => done(null));
  socket.connect(9, "192.0.2.1", () => done(socket.address().address)); // an address kept for documentation
});
