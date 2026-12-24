// The two YouTube choices in the side panel, saved as `youtube` in chrome.storage.local. No chrome.* here so it is unit-testable.

export type Engine = "ubo" | "own";
export interface YoutubeChoice {
  /** `ubo`: uBlock Origin's YouTube rules, built in from vendor/ubo/. `own`: Clearslip's own script (src/youtube.ts). */
  engine: Engine;
  /** When YouTube refuses a video, ask for it again in a form that carries no ads. */
  askAgain: boolean;
}

export const DEFAULT_CHOICE: Readonly<YoutubeChoice> = { engine: "ubo", askAgain: true };

/** One line for "Report a problem": the engine, the date of uBlock Origin's rules, and whether it asks again. */
export const describeChoice = (c: YoutubeChoice, rulesDate: string | undefined): string =>
  `${c.engine === "ubo" ? `uBlock Origin rules of ${rulesDate?.slice(0, 10) ?? "unknown date"}` : "Clearslip's own"}, asks again: ${c.askAgain ? "yes" : "no"}`;

/** What was saved, with anything missing or unknown (an older or newer version's) read as the default. */
export function cleanChoice(v: unknown): YoutubeChoice {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  return { engine: o.engine === "own" ? "own" : DEFAULT_CHOICE.engine, askAgain: typeof o.askAgain === "boolean" ? o.askAgain : DEFAULT_CHOICE.askAgain };
}
