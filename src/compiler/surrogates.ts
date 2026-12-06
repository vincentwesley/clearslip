// Redirect surrogates we ship (static/surrogates/, MIT, written from scratch) and the list names that map to them.

/** Surrogate file -> resource types it can stand in for. */
export const SURROGATES: Record<string, string[]> = {
  "noop.js": ["script"],
  "noop.txt": ["xmlhttprequest", "other"],
  "1x1.gif": ["image"],
  "googletag.js": ["script"],
  "google-ima.js": ["script"],
};

/** `$redirect=NAME` (any `:priority` suffix removed) -> surrogate file. Any other NAME is skipped. */
const ALIASES: Record<string, string> = {
  noopjs: "noop.js",
  "noop.js": "noop.js",
  "noop.txt": "noop.txt",
  nooptext: "noop.txt",
  "1x1.gif": "1x1.gif",
  "1x1-transparent.gif": "1x1.gif",
  "googletagservices_gpt.js": "googletag.js",
  "googletagservices-gpt": "googletag.js",
  "google-ima.js": "google-ima.js",
  "google-ima3": "google-ima.js",
};

export const surrogateFor = (value: string): string | undefined => {
  const name = value.split(":")[0].toLowerCase();
  return Object.hasOwn(ALIASES, name) ? ALIASES[name] : undefined;
};
