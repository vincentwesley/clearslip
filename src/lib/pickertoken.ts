// One-shot tokens that tie a "zap" message to a picker the popup started. Pure: unit-testable.
// The token lives in the picker's isolated world (a page cannot read it) and in the worker's session storage.
export const PICKER_TOKEN_KEY = "__clearslipPickerToken";
export const MAX_TOKENS = 50;

export type Tokens = Record<string, string>;

/** Give a tab a fresh token (replacing any older one); the oldest tabs' tokens are dropped past MAX_TOKENS. */
export function issueToken(t: Tokens, tabId: number, token: string): void {
  delete t[tabId];
  t[tabId] = token;
  for (const k of Object.keys(t).slice(0, Math.max(0, Object.keys(t).length - MAX_TOKENS))) delete t[k];
}

/** True only for the exact token issued for this tab. Does not clear it: the caller does that once the zap is saved. */
export const tokenValid = (t: Tokens, tabId: number, token: unknown): boolean =>
  typeof token === "string" && token.length > 0 && Object.hasOwn(t, tabId) && t[tabId] === token;
