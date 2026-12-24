// Host names as filters write them. Pure, and small enough for the service worker to carry.
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;
export const NON_ASCII = /[\u0080-\uffff]/;

/** Lowercase + punycode a hostname; null if it is not a plain ASCII hostname afterwards. */
export function asciiHost(h: string): string | null {
  let host = h.toLowerCase();
  if (NON_ASCII.test(host)) {
    try {
      host = new URL(`http://${host}/`).hostname;
    } catch {
      return null;
    }
  }
  return HOST_RE.test(host) ? host : null;
}

/** `google.*` entity domains expand to these TLDs at compile time (the one place to edit). */
export const ENTITY_TLDS = ["com", "co.uk", "de", "fr", "it", "es", "ca", "com.au", "co.jp", "co.in", "com.br", "com.sg", "nl", "pl", "ru", "com.mx", "co.id", "com.tr"];

/** A domain from a filter's domain list as hosts: `a.com` -> [a.com], `google.*` -> google.<each TLD>; null if invalid. */
export function expandDomain(bare: string): string[] | null {
  const entity = bare.endsWith(".*");
  const base = entity ? bare.slice(0, -2) : bare;
  if (base.includes("*")) return null;
  const hosts = (entity ? ENTITY_TLDS.map((t) => `${base}.${t}`) : [base]).map(asciiHost);
  return hosts.every((h) => h !== null) ? hosts : null;
}
