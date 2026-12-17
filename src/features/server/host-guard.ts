const LOOPBACK_NAMES = ['localhost', '127.0.0.1', '[::1]'];

/**
 * True when the Host header names a loopback host with exactly the bound port.
 * Anything else (another name, another port, no header) is refused, which blocks
 * DNS rebinding: a rebound page still sends its own domain in Host.
 */
export function isAllowedHost(header: string | undefined, port: number): boolean {
  if (header === undefined) return false;
  const value = header.toLowerCase();
  return LOOPBACK_NAMES.some((name) => value === `${name}:${port}`);
}
