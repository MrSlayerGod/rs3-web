import { test } from "node:test";
import assert from "node:assert/strict";
import type { NetworkInterfaceInfo } from "node:os";
import { homeNetwork } from "../src/homeNetwork.ts";

const at = (address: string, bits: number) => [{ address, cidr: `${address}/${bits}`, family: "IPv4", internal: false, mac: "", netmask: "" }] as NetworkInterfaceInfo[];
const ADAPTERS = { "Ethernet (Home)": at("192.168.1.50", 24), "Ethernet (Virtual)": at("172.30.0.1", 20), VPN: at("100.80.1.2", 32), WiFi: at("169.254.3.4", 16), Loopback: at("127.0.0.1", 8) };

test("the address that the internet is reached from, with only its own network", () => {
  const home = homeNetwork(ADAPTERS, "192.168.1.50");
  assert.equal(home.address, "192.168.1.50");
  assert.deepEqual(["192.168.1.9", "192.168.1.50", "127.0.0.1"].map(home.includes), [true, true, true]);
  assert.deepEqual(["192.168.2.9", "172.30.0.5", "100.80.1.2", "8.8.8.8", "fe80::1", ""].map(home.includes), Array(6).fill(false));
});

test("a chosen address wins; what is no home address is refused, with the ones there are", () => {
  assert.equal(homeNetwork(ADAPTERS, "192.168.1.50", "172.30.0.1").address, "172.30.0.1");
  for (const [outgoing, wanted] of [["100.80.1.2"], [null], ["192.168.1.50", "100.80.1.2"], ["192.168.1.50", "0.0.0.0"], ["192.168.1.50", "192.168.1.5"]] as [string | null, string?][]) {
    assert.throws(() => homeNetwork(ADAPTERS, outgoing, wanted), /192\.168\.1\.50 \(Ethernet \(Home\)\), 172\.30\.0\.1/);
  }
});
