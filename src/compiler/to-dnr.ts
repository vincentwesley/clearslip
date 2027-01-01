import { surrogatePath } from "./surrogates.ts";
import type { DnrCondition, Filter, RuleBody } from "./types.ts";

/** A redirect ties with allow rules (2), where DNR lets the allow win, and beats plain blocks (1). */
export const PRIORITY = { block: 1, allow: 2, redirect: 2, important: 3 } as const;

export function toRule(f: Filter): RuleBody {
  const c: DnrCondition = {};
  if (f.kind === "regex") c.regexFilter = f.pattern;
  else if (f.pattern !== "") c.urlFilter = f.pattern;
  c.isUrlFilterCaseSensitive = f.matchCase;
  if (f.document) c.resourceTypes = ["main_frame", "sub_frame"];
  else {
    const inc = f.types.filter((t) => !f.notTypes.includes(t));
    if (inc.length) c.resourceTypes = [...new Set(inc)];
    // DNR: excludedResourceTypes alone also matches main_frame, so exclude it explicitly.
    else if (f.notTypes.length) c.excludedResourceTypes = [...new Set([...f.notTypes, "main_frame"])];
  }
  if (f.thirdParty !== null) c.domainType = f.thirdParty ? "thirdParty" : "firstParty";
  if (f.domains.length) c.initiatorDomains = f.domains;
  if (f.notDomains.length) c.excludedInitiatorDomains = f.notDomains;
  if (f.to?.length) c.requestDomains = f.to;
  if (f.notTo?.length) c.excludedRequestDomains = f.notTo;
  if (f.methods?.length) c.requestMethods = f.methods;
  if (f.notMethods?.length) c.excludedRequestMethods = f.notMethods;
  if (f.redirect) {
    const redirect = { extensionPath: surrogatePath(f.redirect.file) };
    return { priority: f.important ? PRIORITY.important : PRIORITY.redirect, action: { type: "redirect", redirect }, condition: c };
  }
  if (f.removeParam !== undefined) {
    const redirect = { transform: { queryTransform: { removeParams: [f.removeParam] } } };
    return { priority: PRIORITY.block, action: { type: "redirect", redirect }, condition: c };
  }
  if (f.exception) {
    return { priority: PRIORITY.allow, action: { type: f.document ? "allowAllRequests" : "allow" }, condition: c };
  }
  return { priority: f.important ? PRIORITY.important : PRIORITY.block, action: { type: "block" }, condition: c };
}
