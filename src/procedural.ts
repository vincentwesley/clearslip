// Isolated-world script, injected by the service worker only into frames whose host has procedural list rules
// (`host#?#css:has-text(..)`). It hides matched elements, or does the one thing the rule names instead (take the element, an
// attribute or a class away, or set a style). Reads element text locally; sends nothing.
import { evaluate, matches, type El, type Env } from "./lib/procedural";
import type { PRule } from "./compiler/procedural";

const env: Env = {
  style: (e, pseudo, prop) => getComputedStyle(e as unknown as Element, pseudo || null).getPropertyValue(prop),
  xpath: (e, expr) => {
    const r = document.evaluate(expr, e as unknown as Node, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE);
    return Array.from({ length: r.snapshotLength }, (_, i) => r.snapshotItem(i)).filter((n): n is Element => n instanceof Element) as unknown as El[];
  },
};

let started = false;
(globalThis as { clearslipProcedural?: (rules: PRule[]) => void }).clearslipProcedural = (rules) => {
  if (started || !rules.length) return;
  started = true;
  const hidden = new WeakSet<El>();
  /** Rules for some paths only: what each hid, to show it again on another path of the same page. */
  const byPath = new Map<PRule, Set<HTMLElement>>();
  const act = (rule: PRule, e: El): void => {
    const h = e as unknown as HTMLElement;
    const a = rule.a;
    if (!a) {
      if (hidden.has(e)) return;
      hidden.add(e);
      h.style?.setProperty("display", "none", "important");
      if (rule.p !== undefined) byPath.set(rule, (byPath.get(rule) ?? new Set()).add(h));
    } else if (a[0] === "remove") h.remove();
    else if (a[0] === "style") {
      for (const d of a[1].split(";")) {
        const m = /^\s*([a-z-]+)\s*:\s*(.+?)\s*(!important)?\s*$/i.exec(d);
        if (m && h.style?.getPropertyValue(m[1]) !== m[2]) h.style?.setProperty(m[1], m[2], m[3] ? "important" : "");
      }
    } else if (a[0] === "attr") h.getAttributeNames().filter((n) => matches(a[1], n)).forEach((n) => h.removeAttribute(n));
    else h.classList.remove(...[...h.classList].filter((n) => matches(a[1], n)));
  };
  const pass = () => {
    const path = location.pathname + location.search;
    for (const rule of rules) {
      if (rule.p !== undefined && !matches(rule.p, path, true)) {
        for (const h of byPath.get(rule) ?? []) {
          h.style.removeProperty("display");
          hidden.delete(h as unknown as El);
        }
        byPath.delete(rule);
        continue;
      }
      if (rule.m !== undefined && !matchMedia(rule.m).matches) continue;
      for (const e of evaluate(document, rule, env)) act(rule, e);
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    timer ??= setTimeout(() => {
      timer = undefined;
      pass();
    }, 100); // at most one pass per 100 ms
  };
  pass();
  // Attribute changes matter only to rules that look at or change attributes.
  const attributes = rules.some((r) => r.a?.[0] === "attr" || r.a?.[0] === "class" || r.a?.[0] === "style" || r.o.some((o) => o[0] === "a" || o[0] === "c"));
  new MutationObserver(later).observe(document, { childList: true, subtree: true, characterData: true, attributes });
};
