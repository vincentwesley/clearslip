import type { CosmeticReport, CosmeticResult } from "./cosmetic.ts";

// Minimal DNR types, defined here so the compiler never depends on @types/chrome.
// Single source for list and ruleset ids; the manifest, build and runtime all derive from these.
export const LIST_IDS = ["easylist", "easyprivacy", "clearslip-sg", "ublock", "cookies"] as const;
export type ListId = (typeof LIST_IDS)[number];
/** `url` is "" for lists that are never downloaded: Clearslip's own (lists/clearslip-sg.txt) and the ones from vendor/ubo/. */
export const LISTS: Record<ListId, { name: string; url: string }> = {
  easylist: { name: "EasyList", url: "https://easylist.to/easylist/easylist.txt" },
  easyprivacy: { name: "EasyPrivacy", url: "https://easylist.to/easylist/easyprivacy.txt" },
  "clearslip-sg": { name: "Clearslip's own list", url: "" },
  ublock: { name: "uBlock Origin filters", url: "" },
  cookies: { name: "Cookie notices", url: "" },
};
/** The lists that are always on. `cookies` has its own ruleset, behind a switch. */
export const MAIN_LISTS = ["easylist", "easyprivacy", "clearslip-sg", "ublock"] as const satisfies readonly ListId[];

export const DETAIL_IDS = ["detail-easylist", "detail-easyprivacy", "detail-clearslip-sg", "detail-ublock"] as const;
/** `transforms` holds every redirect and removeParams rule so `compact` stays block/allow only. */
export const RULESET_IDS = ["compact", "transforms", ...DETAIL_IDS] as const;
/** The cookie-notice rules (off until the person switches them on). */
export const COOKIE_RULESET = "cookies";
export type RulesetId = (typeof RULESET_IDS)[number];

export type RuleActionType = "block" | "allow" | "allowAllRequests" | "redirect";

export interface DnrAction {
  type: RuleActionType;
  redirect?: { extensionPath: string } | { url: string } | { transform: { queryTransform: { removeParams: string[] } } };
}

export interface DnrCondition {
  urlFilter?: string;
  regexFilter?: string;
  isUrlFilterCaseSensitive?: boolean;
  resourceTypes?: string[];
  excludedResourceTypes?: string[];
  domainType?: "firstParty" | "thirdParty";
  initiatorDomains?: string[];
  excludedInitiatorDomains?: string[];
  requestMethods?: string[];
  excludedRequestMethods?: string[];
  requestDomains?: string[];
  excludedRequestDomains?: string[];
}

export interface DnrRule {
  id: number;
  priority: number;
  action: DnrAction;
  condition: DnrCondition;
}

/** A parsed network filter (ABP syntax), already normalised (ASCII, lowercase domains, DNR type names). */
export interface Filter {
  raw: string;
  list: ListId;
  exception: boolean;
  kind: "url" | "regex";
  pattern: string; // urlFilter text or regex source (no slashes); may be "" when domains are given
  types: string[]; // DNR resource types (include); may contain main_frame
  notTypes: string[];
  thirdParty: boolean | null; // true = thirdParty, false = firstParty
  domains: string[];
  notDomains: string[];
  matchCase: boolean;
  important: boolean;
  badfilter: boolean;
  document: boolean; // exception with $document -> allowAllRequests
  redirect?: { file: string; rule: boolean }; // `$redirect` / `$redirect-rule`: our surrogate (static/surrogates/<file>)
  methods?: string[]; // `$method=get|post`
  notMethods?: string[];
  to?: string[]; // `$to=a.com`: only requests to these hosts
  notTo?: string[]; // `$to=~a.com`, `$denyallow=a.com`: not requests to these hosts
  removeParam?: string; // `$removeparam=name`
}

export type ParseResult = { ok: true; filter: Filter } | { ok: false; reason: string };

/** A rule before ids are assigned. */
export type RuleBody = Omit<DnrRule, "id">;

/** `map-detail-*.json`: index = rule id (0 is null), entry = the original filter text. */
export type DetailMap = (string | null)[];
/** `map-compact.json`: index = rule id (0 is null), entry = [index into LIST_IDS, merged filter count, first filter]. */
export type CompactMap = ([number, number, string] | null)[];
export type RuleMap = DetailMap | CompactMap;

export interface ListInput {
  id: ListId;
  text: string;
}

export interface SourceInfo {
  id: string;
  url: string;
  fetchedAt: string;
  sha256: string;
  lines: number;
}

export interface Report {
  generatedAt: string;
  sources: SourceInfo[];
  perList: Record<string, { parsed: number; converted: number; skipped: Record<string, number> }>;
  rulesets: Record<string, { rules: number; regexRules: number }>;
  compactCut: number;
  cosmetic: CosmeticReport;
}

export interface CompileResult {
  cosmetic: CosmeticResult;
  rulesets: Record<RulesetId, DnrRule[]>;
  maps: Record<RulesetId, RuleMap>;
  report: Report;
}
