// Element picker. Injected into the top frame of one tab by the service worker, only after an explicit click
// on "Hide something on this page". It touches the page's DOM only through one host element with a closed
// shadow root, and sends exactly one message ({ type: "zap", selector, token }) when the user presses Hide.
import { PICKER_TOKEN_KEY } from "./lib/pickertoken";
import { buildSelector, type Ctx, type El } from "./lib/selector";

const FLAG = "__clearslipPicker";
const g = globalThis as unknown as Record<string, unknown>;

if (!g[FLAG]) {
  g[FLAG] = true;
  const doc = document;
  const host = doc.createElement("div");
  host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none";
  const shadow = host.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet(); // constructed, so a page CSP that blocks inline <style> cannot break it
  sheet.replaceSync(`
    *{box-sizing:border-box}
    .veil{position:fixed;inset:0;pointer-events:auto;cursor:crosshair}
    .box{position:fixed;display:none;pointer-events:none;outline:2px solid #4fe0a0;outline-offset:-1px;background:rgba(79,224,160,.18);box-shadow:0 0 0 1px #11150e}
    .bar{position:fixed;right:12px;bottom:12px;max-width:min(420px,calc(100vw - 24px));display:grid;gap:8px;padding:12px;pointer-events:auto;
      background:#1a2015;color:#e9f0df;font:14px/1.4 system-ui,sans-serif;box-shadow:0 -2px #6f8560,0 2px #6f8560,-2px 0 #6f8560,2px 0 #6f8560,4px 4px 0 2px #e9a07f}
    .msg{margin:0}.sel{margin:0;font:12px/1.4 ui-monospace,Consolas,monospace;overflow-wrap:anywhere;color:#aebb9f}
    .row{display:flex;gap:8px;flex-wrap:wrap}
    button{min-width:48px;min-height:48px;padding:0 16px;font:600 14px system-ui,sans-serif;border:2px solid #4fe0a0;border-radius:0;cursor:pointer;background:#4fe0a0;color:#04140b}
    button.ghost{background:transparent;color:#e9f0df}
    button:disabled{opacity:.5;cursor:default}
    button:focus-visible{outline:2px solid #7db4ff;outline-offset:2px}`);
  shadow.adoptedStyleSheets = [sheet];

  const el = (tag: string, cls?: string, text?: string): HTMLElement => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  // Lies over the page, so nothing on it is pressed by accident and a frame (most ads) can be picked as a whole.
  const veil = el("div", "veil");
  const box = el("div", "box");
  const bar = el("div", "bar");
  bar.setAttribute("role", "dialog");
  bar.setAttribute("aria-label", "Clearslip: hide something");
  const msg = el("p", "msg", "Click what you want to hide, or move with the arrow keys and press Enter. Esc cancels.");
  msg.setAttribute("role", "status");
  const selText = el("p", "sel");
  const buttons = el("div", "row");
  const hideBtn = el("button", undefined, "Hide") as HTMLButtonElement;
  const cancelBtn = el("button", "ghost", "Cancel") as HTMLButtonElement;
  hideBtn.type = cancelBtn.type = "button";
  hideBtn.disabled = true;
  buttons.append(hideBtn, cancelBtn);
  bar.append(msg, selText, buttons);
  bar.tabIndex = -1;
  shadow.append(veil, box, bar);
  doc.documentElement.append(host);
  bar.focus({ preventScroll: true }); // keys would go to a frame that has the focus

  const ctx: Ctx = {
    query: (s) => {
      try {
        return [...doc.querySelectorAll(s)] as unknown as El[];
      } catch {
        return [];
      }
    },
    escape: (s) => CSS.escape(s),
  };
  const usable = (e: Element | null): e is HTMLElement => !!e && e !== doc.documentElement && e !== doc.body && !host.contains(e) && e !== host;
  const under = (x: number, y: number): HTMLElement | null => doc.elementsFromPoint(x, y).find(usable) ?? null;
  /** Meant for the toolbar: over it, or a button pressed with the keyboard. */
  const onBar = (e: MouseEvent): boolean => {
    const r = bar.getBoundingClientRect();
    return (e.type === "click" && e.detail === 0) || (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
  };
  /** What a box is, for the eyes and for a screen reader: "div, 300 by 250: Buy now". */
  const describe = (e: Element): string => {
    const r = e.getBoundingClientRect();
    let what = e.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) ?? "";
    if (e instanceof HTMLIFrameElement) {
      try {
        what = `a frame from ${new URL(e.src).host}`;
      } catch {
        what = "a frame";
      }
    }
    return `${e.localName}, ${Math.round(r.width)} by ${Math.round(r.height)}${what ? `: ${what}` : ""}`;
  };

  let hover: Element | null = null;
  let chosen: Element | null = null;
  const narrower: Element[] = []; // where ArrowDown goes back to
  let selector: string | null = null;
  let busy = false;

  const outline = (e: Element | null): void => {
    if (!e || !usable(e)) return void (box.style.display = "none");
    const r = e.getBoundingClientRect();
    Object.assign(box.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  const refresh = (): void => {
    outline(chosen ?? hover);
    if (!chosen) return;
    selector = buildSelector(chosen as unknown as El, ctx);
    hideBtn.disabled = busy || !selector;
    if (selector) {
      const n = ctx.query(selector).length;
      msg.textContent = `${describe(chosen)}. Matches ${n} element${n === 1 ? "" : "s"}. Up and Down arrows change the size.`;
      selText.textContent = selector;
    } else {
      msg.textContent = "Cannot build a safe rule for this element. Try the Up arrow key.";
      selText.textContent = "";
    }
  };

  const listeners: [string, (e: never) => void, AddEventListenerOptions][] = [];
  const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, opts: AddEventListenerOptions = { capture: true }): void => {
    const real = (e: WindowEventMap[K]): void => (e.isTrusted ? fn(e) : undefined); // the person's own clicks and keys, not ones the page makes up
    window.addEventListener(type, real, opts);
    listeners.push([type, real as (e: never) => void, opts]);
  };
  const stop = (e: Event): void => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const cleanup = (): void => {
    for (const [t, fn, o] of listeners) window.removeEventListener(t, fn as EventListener, o);
    host.remove();
    delete g[FLAG];
    delete g[PICKER_TOKEN_KEY];
  };

  on("pointermove", (e) => {
    if (chosen) return;
    hover = onBar(e) ? null : under(e.clientX, e.clientY);
    outline(hover);
  });
  const choose = (e: Element): void => {
    chosen = e;
    narrower.length = 0;
    refresh();
    hideBtn.focus();
  };
  // By keyboard: left and right go to the box before and after, up to the one around it, down into it.
  const big = (e: Element | null): e is HTMLElement => usable(e) && e.getBoundingClientRect().width > 4 && e.getBoundingClientRect().height > 4;
  const step = (from: Element, key: string): Element | null => {
    if (key === "ArrowUp") return big(from.parentElement) ? from.parentElement : null;
    if (key === "ArrowDown") return [...from.children].find(big) ?? null;
    const next = (e: Element): Element | null => (key === "ArrowRight" ? e.nextElementSibling : e.previousElementSibling);
    for (let e: Element | null = from; e && e !== doc.body; e = e.parentElement) for (let s = next(e); s; s = next(s)) if (big(s)) return s;
    return null;
  };
  const move = (key: string): void => {
    const to = hover?.isConnected ? step(hover, key) : (under(innerWidth / 2, innerHeight / 2) ?? [...doc.body.children].find(big) ?? null);
    if (!to) return;
    hover = to;
    hover.scrollIntoView({ block: "nearest", inline: "nearest" });
    outline(hover);
    msg.textContent = `${describe(hover)}. Enter chooses it.`;
  };
  // The page must not see the pick: swallow the whole press sequence, not just click.
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "auxclick", "dblclick", "contextmenu"] as const)
    on(type, (e) => {
      if (!onBar(e)) stop(e);
    });
  on("click", (e) => {
    if (onBar(e)) return; // the toolbar's own buttons
    stop(e);
    const t = chosen ? null : under(e.clientX, e.clientY);
    if (t) choose(t);
  });
  on("keydown", (e) => {
    if (e.key === "Escape") {
      stop(e);
      cleanup();
    } else if (!chosen && e.key.startsWith("Arrow")) {
      stop(e);
      move(e.key);
    } else if (!chosen && e.key === "Enter" && hover && shadow.activeElement !== cancelBtn) {
      stop(e);
      choose(hover);
    } else if (chosen && e.key === "ArrowUp") {
      stop(e);
      if (usable(chosen.parentElement)) {
        narrower.push(chosen);
        chosen = chosen.parentElement;
        refresh();
      }
    } else if (chosen && e.key === "ArrowDown") {
      stop(e);
      chosen = narrower.pop() ?? chosen;
      refresh();
    }
  });
  on("scroll", () => outline(chosen ?? hover), { capture: true, passive: true });
  on("resize", () => outline(chosen ?? hover), { passive: true });

  cancelBtn.addEventListener("click", cleanup);
  hideBtn.addEventListener("click", () => {
    if (!selector || busy) return;
    busy = true;
    hideBtn.disabled = true;
    const reasons: Record<string, string> = {
      "limit-selectors": "Too many hidden items on this site (limit 100). Show some again in the side panel first.",
      "limit-hosts": "Too many sites have hidden items (limit 500).",
      incognito: "Hidden items are not saved in private windows.",
      unsupported: "Clearslip is paused on this site. Turn it on to hide items.",
    };
    chrome.runtime.sendMessage({ type: "zap", selector, token: g[PICKER_TOKEN_KEY] }).then(
      (res: { ok?: boolean; reason?: string } | undefined) => {
        if (res?.ok) return cleanup();
        busy = false;
        refresh();
        msg.textContent = (res?.reason && reasons[res.reason]) || "Could not save this rule.";
      },
      () => {
        busy = false;
        hideBtn.disabled = false;
        msg.textContent = "Could not reach Clearslip. Reload the page and try again.";
      },
    );
  });
}
