const LOOPBACK_NAMES = ['localhost', '127.0.0.1', '[::1]'];
const WILDCARD_HOSTS = ['', '0.0.0.0', '::', '[::]'];

/** The Host-header spelling of a bound address: IPv6 literals are bracketed, names are lowercased. */
function hostSpelling(bound: string): string {
  const lower = bound.toLowerCase();
  return lower.includes(':') && !lower.startsWith('[') ? `[${lower}]` : lower;
}

/**
 * True when the Host header names a loopback host, or the host the server was
 * bound to, with exactly the bound port. Anything else (another name, another
 * port, no header) is refused, which blocks DNS rebinding: a rebound page still
 * sends its own domain in Host. A wildcard bind adds no name, so it is reached
 * through localhost only.
 */
export function isAllowedHost(header: string | undefined, port: number, boundHost?: string): boolean {
  if (header === undefined) return false;
  const value = header.toLowerCase();
  const names =
    boundHost === undefined || WILDCARD_HOSTS.includes(boundHost.toLowerCase())
      ? LOOPBACK_NAMES
      : [...LOOPBACK_NAMES, hostSpelling(boundHost)];
  return names.some((name) => value === `${name}:${port}`);
}
