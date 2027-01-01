// Which addresses a pasted link may lead to: public ones only. Without this, a link could make the server read
// the router, the NAS or any other service at home.
import { BlockList, isIP } from 'node:net';

const v4 = new BlockList();
for (const range of [
  '0.0.0.0/8', // "this" network
  '10.0.0.0/8',
  '100.64.0.0/10', // carrier NAT, and Tailscale
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4', // multicast
  '240.0.0.0/4', // reserved, and broadcast
]) {
  const [net, bits] = range.split('/') as [string, string];
  v4.addSubnet(net, Number(bits), 'ipv4');
}

// IPv6 the other way round: only global unicast is allowed. That leaves out loopback, link-local, private (also
// Tailscale's), multicast, and IPv4 addresses written as IPv6.
const v6Global = new BlockList();
v6Global.addSubnet('2000::', 3, 'ipv6');
const v6Special = new BlockList();
v6Special.addSubnet('2001::', 23, 'ipv6'); // Teredo and other special uses
v6Special.addSubnet('2001:db8::', 32, 'ipv6');
v6Special.addSubnet('2002::', 16, 'ipv6'); // 6to4, which can hide a private IPv4
v6Special.addSubnet('3fff::', 20, 'ipv6');

export function isPublicAddress(address: string): boolean {
  if (address.includes('%')) return false; // an IPv6 zone is always local
  const kind = isIP(address);
  if (kind === 4) return !v4.check(address, 'ipv4');
  if (kind === 6) return v6Global.check(address, 'ipv6') && !v6Special.check(address, 'ipv6');
  return false;
}
