import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { BlockList, isIP } from 'node:net'

/**
 * Push subscriptions name a URL the server will later POST to. Push services are public hosts,
 * so a subscription must never point the server into its own network: not by name ("localhost",
 * "router"), not by IP, and not by a public-looking name that resolves to a private address.
 */

const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96], // NAT64 of an IPv4 address
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
] as const)
  blocked.addSubnet(net, bits, 'ipv6')

/** A public address the server may connect to. */
export function publicAddress(ip: string): boolean {
  const v = isIP(ip)
  if (!v) return false
  // An IPv4 address written as IPv6 (::ffff:10.0.0.1) is judged as the IPv4 address it is.
  const mapped = v === 6 ? ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1] : undefined
  if (mapped) return !blocked.check(mapped, 'ipv4')
  return !blocked.check(ip, v === 4 ? 'ipv4' : 'ipv6')
}

/** The name alone: a public-looking https host, not an IP literal or a local name. */
export function publicName(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    if (u.protocol !== 'https:') return false
    const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) return false
    return !isIP(h) // push services use names
  } catch {
    return false
  }
}

export type Resolver = (host: string) => Promise<string[]>

export const resolveAll: Resolver = (host) =>
  new Promise((resolve, reject) => dnsLookup(host, { all: true }, (err, list) => (err ? reject(err) : resolve(list.map((a) => a.address)))))

/** The name passes, and every address it resolves to right now is public. */
export async function publicEndpoint(endpoint: string, resolve: Resolver = resolveAll): Promise<boolean> {
  if (!publicName(endpoint)) return false
  try {
    const addrs = await resolve(new URL(endpoint).hostname)
    return addrs.length > 0 && addrs.every(publicAddress)
  } catch {
    return false
  }
}

/**
 * A `lookup` for an https.Agent that refuses private addresses at connect time, so a name that
 * passed when it was subscribed can't be pointed somewhere private later (DNS rebinding).
 */
export function guardedLookup(
  host: string,
  options: { family?: number | string; all?: boolean },
  cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
) {
  dnsLookup(host, { all: true, family: typeof options.family === 'number' ? options.family : 0 }, (err, list) => {
    if (err) return cb(err, '')
    const bad = list.find((a) => !publicAddress(a.address))
    if (bad || !list.length) return cb(Object.assign(new Error(`Refusing to connect to a private address for ${host}`), { code: 'EPRIVATE' }), '')
    if (options.all) return cb(null, list)
    cb(null, list[0].address, list[0].family)
  })
}
