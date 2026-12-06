// Isolated-world script, injected by the service worker only into frames whose host has procedural list rules
// (`host#?#css:has-text(..)`). It only sets `display:none !important` on matched elements. Reads element text locally; sends nothing.
import { evaluate, type El } from "./lib/procedural";
import type { PRule } from "./compiler/procedural";

let started = false;
(globalThis as { clearslipProcedural?: (rules: PRule[]) => void }).clearslipProcedural = (rules) => {
  if (started || !rules.length) return;
  started = true;
  const hidden = new WeakSet<El>();
  const pass = () => {
    for (const rule of rules)
      for (const el of evaluate(document, rule)) {
        if (hidden.has(el)) continue;
        hidden.add(el);
        (el as unknown as HTMLElement).style?.setProperty("display", "none", "important");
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
  new MutationObserver(later).observe(document, { childList: true, subtree: true, characterData: true });
};
