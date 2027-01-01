// Isolated-world script, injected by the service worker into the top frame once the page has settled ("Empty ad boxes" in the side
// panel, on by default). Blocking an ad often leaves its box behind: a grey gap, or a whole empty column beside the article. This
// hides a box only when it is named like an ad and there is nothing in it to see, and lets the text beside an empty column use the
// room. Whatever arrives in a hidden box later brings it back. It reads sizes and text on the page; it keeps and sends nothing.
import { isAdName, isLabel } from "./lib/adnames";

const STOP = "html,body,main,article,form,table,tbody,tr,nav,header,footer,[role=main]";
const SOLID = "img,picture,video,audio,canvas,svg,iframe,embed,object,input,button,select,textarea,progress,meter";
const [MIN_W, MIN_H, MIN_FREE, MAX_CLIMB, MAX_HIDDEN, MAX_PASSES] = [40, 20, 120, 8, 60, 40];

/** Takes up room. See-through things count too: pages fade their content in. */
const seen = (e: Element): boolean => {
  const r = e.getBoundingClientRect();
  return r.width > 1 && r.height > 1;
};
/** Something that isn't shown yet but is no ad: a closed tab, a picture that loads when scrolled to. */
const waiting = (e: Element): boolean =>
  !seen(e) && !isAdName(e.id, e.getAttribute("class") ?? "") && !e.matches("script,style,link,meta,noscript,template") &&
  ((e.textContent?.trim().length ?? 0) > 20 || e.matches("img[data-src],img[loading=lazy]") || !!e.querySelector("img[data-src],img[loading=lazy]"));
const emptyFrame = (f: HTMLIFrameElement): boolean => {
  try {
    const b = f.contentDocument?.body; // a frame from elsewhere throws or gives null: then it holds something
    return !!b && !b.childElementCount && !b.textContent?.trim();
  } catch {
    return false;
  }
};
/** Nothing in it to see, apart from the word "Advertisement". */
function blank(e: Element): boolean {
  const text = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  let words = "";
  for (let n = text.nextNode(); n; n = text.nextNode()) {
    const t = n.nodeValue?.trim();
    if (!t || !n.parentElement || n.parentElement.closest("script,style,noscript,template") || !seen(n.parentElement)) continue;
    words += ` ${t}`;
    if (words.length > 40) return false;
  }
  if (words && !isLabel(words)) return false;
  if ([...(e.matches(SOLID) ? [e] : []), ...e.querySelectorAll(SOLID)].some((x) => seen(x) && !(x instanceof HTMLIFrameElement && emptyFrame(x)))) return false;
  for (const x of [e, ...e.querySelectorAll("*")]) {
    if (!seen(x)) continue;
    if (getComputedStyle(x).backgroundImage.includes("url(")) return false;
    if (x.localName.includes("-") && chrome.dom.openOrClosedShadowRoot(x as HTMLElement)?.childElementCount) return false;
  }
  return true;
}

type Style = [HTMLElement, prop: string, value: string, priority: string];
const set = (e: HTMLElement, prop: string, value: string, log: Style[]): void => {
  log.push([e, prop, e.style.getPropertyValue(prop), e.style.getPropertyPriority(prop)]);
  e.style.setProperty(prop, value, "important");
};
const undo = (log: Style[]): void => {
  for (const [e, prop, value, priority] of log.reverse()) if (value) e.style.setProperty(prop, value, priority); else e.style.removeProperty(prop);
  log.length = 0;
};

/** After a column of `row` went away: let the widest one left take its room. Kept only if it really grew and nothing spilled over. */
function useRoom(row: HTMLElement, log: Style[]): void {
  const cs = getComputedStyle(row);
  const kids = [...row.children].filter((k): k is HTMLElement => k instanceof HTMLElement && seen(k) && !["absolute", "fixed"].includes(getComputedStyle(k).position));
  if (!kids.length) return;
  const main = kids.reduce((a, b) => (b.offsetWidth > a.offsetWidth ? b : a));
  const box = row.getBoundingClientRect();
  const inner = box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const m = main.getBoundingClientRect();
  const beside = kids.filter((k) => k !== main && k.offsetTop < main.offsetTop + main.offsetHeight && k.offsetTop + k.offsetHeight > main.offsetTop);
  const free = inner - m.width - beside.reduce((s, k) => s + k.getBoundingClientRect().width, 0);
  if (free < MIN_FREE || m.width < 200) return;
  const tries: (() => void)[] = [];
  if (cs.display.includes("grid")) {
    const tracks = cs.gridTemplateColumns.split(" ").map(parseFloat);
    if (tracks.length < 2 || tracks.some(Number.isNaN)) return;
    const gap = parseFloat(cs.columnGap) || 0;
    let x = box.left + parseFloat(cs.paddingLeft);
    let given = false;
    const next = tracks.map((w) => {
      const [from, to] = [x, x + w];
      x = to + gap;
      const holds = (k: HTMLElement): boolean => Math.min(k.getBoundingClientRect().right, to) - Math.max(k.getBoundingClientRect().left, from) > 2;
      if (holds(main)) {
        if (given) return `${w}px`;
        given = true;
        return `minmax(${w}px, 1fr)`;
      }
      return kids.some(holds) ? `${w}px` : "0px";
    });
    tries.push(() => set(row, "grid-template-columns", next.join(" "), log));
    if (kids.every((k) => k === main || !beside.includes(k))) tries.push(() => {
      set(row, "grid-template-columns", "minmax(0, 1fr)", log);
      set(main, "grid-column", "1 / -1", log);
    });
  } else if (cs.display.includes("flex")) {
    if (!cs.flexDirection.startsWith("row")) return;
    tries.push(() => {
      set(main, "max-width", "none", log);
      set(main, "width", "auto", log);
      set(main, "flex", "1 1 0%", log);
    });
  } else {
    tries.push(() => {
      set(main, "max-width", "none", log);
      set(main, "width", `${(100 * (m.width + free - 1)) / inner}%`, log);
    });
  }
  const wide = document.documentElement.scrollWidth;
  for (const attempt of tries) {
    const from = log.length;
    attempt();
    if (main.getBoundingClientRect().width >= m.width + free * 0.6 && row.scrollWidth <= row.clientWidth + 1 && document.documentElement.scrollWidth <= wide) return;
    undo(log.splice(from));
  }
}

interface Hidden { box: HTMLElement; log: Style[]; watch: MutationObserver }
const hidden: Hidden[] = [];
/** Boxes that turned out to hold something after all: never touched again on this page. */
const alive = new WeakSet<Element>();

/** Next to another part of the page, so an empty column rather than a gap in the text. */
function besideSomething(box: HTMLElement): boolean {
  const b = box.getBoundingClientRect();
  return [...(box.parentElement?.children ?? [])].some((k) => {
    const r = k.getBoundingClientRect();
    return k !== box && seen(k) && r.top <= b.bottom && r.bottom > b.top && (r.left >= b.right - 1 || r.right <= b.left + 1);
  });
}

function hide(box: HTMLElement): void {
  const row = box.parentElement;
  const sideBySide = besideSomething(box);
  const log: Style[] = [];
  set(box, "display", "none", log);
  if (row && sideBySide) useRoom(row, log);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const entry: Hidden = {
    box,
    log,
    watch: new MutationObserver(() => {
      timer ??= setTimeout(() => {
        timer = undefined;
        undo(log);
        hidden.splice(hidden.indexOf(entry), 1);
        entry.watch.disconnect();
        if (box.isConnected && blank(box)) hide(box);
        else alive.add(box);
      }, 300);
    }),
  };
  entry.watch.observe(box, { childList: true, subtree: true, characterData: true });
  hidden.push(entry);
}

/** The largest blank box around an ad slot, or null when there is nothing to gain. */
function emptyBox(slot: HTMLElement): HTMLElement | null {
  if (slot.matches(STOP) || !blank(slot)) return null;
  let box = slot;
  for (let i = 0; i < MAX_CLIMB; i++) {
    const p = box.parentElement;
    if (!p || p.matches(STOP) || p.querySelector("main,article,h1,[role=main]") || [...p.children].some((k) => k !== box && waiting(k)) || !blank(p)) break;
    box = p;
  }
  const r = box.getBoundingClientRect();
  if (alive.has(box)) return null;
  // A column whose ads are already gone has no height left, but still keeps its width from the text beside it.
  return (r.width >= MIN_W && r.height >= MIN_H) || (r.width >= MIN_FREE && besideSomething(box)) ? box : null;
}

let zaps: string[] = [];
let auto = true;
function pass(): void {
  if (auto) for (const e of document.querySelectorAll<HTMLElement>('[id*="ad" i],[class*="ad" i],[id*="gpt" i],[class*="dfp" i],[class*="mpu" i],[class*="sponsor" i],[class*="taboola" i],[class*="outbrain" i],[class*="leaderboard" i],[class*="skyscraper" i],[data-google-query-id]')) {
    if (hidden.length >= MAX_HIDDEN) break;
    if (!isAdName(e.id, e.getAttribute("class") ?? "") && !e.dataset.googleQueryId) continue;
    if (hidden.some((h) => h.box.contains(e))) continue;
    const box = emptyBox(e);
    if (box) hide(box);
  }
  // A column the person hid with "Hide something" (its rule already hides it): the rest of its row may use the room.
  for (const s of zaps) {
    for (const e of document.querySelectorAll<HTMLElement>(s)) {
      const row = e.parentElement;
      if (!row || row === document.body || widened.has(row)) continue;
      const log: Style[] = [];
      useRoom(row, log);
      if (log.length) widened.set(row, log);
    }
  }
}
const widened = new Map<HTMLElement, Style[]>();

let passes = 0;
const run = (): void => {
  if (passes++ < MAX_PASSES && document.visibilityState !== "hidden") pass();
};
let started = false;
(globalThis as { clearslipBoxes?: (sels: string[], auto: boolean) => void }).clearslipBoxes = (sels, ads) => {
  zaps = sels;
  auto = ads;
  if (started) return run();
  started = true;
  const settle = (): void => [600, 2500, 7000].forEach((ms) => setTimeout(run, ms));
  if (document.readyState === "complete") settle();
  else addEventListener("load", settle, { once: true });
  // Pages that build themselves as you scroll or click: look again when they go quiet.
  let quiet: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver(() => {
    clearTimeout(quiet);
    quiet = setTimeout(run, 1500);
  }).observe(document.documentElement, { childList: true, subtree: true });
  // Sizes that fitted the old window may not fit the new one.
  let resized: ReturnType<typeof setTimeout> | undefined;
  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width) return;
    width = innerWidth;
    clearTimeout(resized);
    resized = setTimeout(() => {
      for (const h of hidden.splice(0)) {
        h.watch.disconnect();
        undo(h.log);
      }
      for (const log of widened.values()) undo(log);
      widened.clear();
      passes = 0;
      run();
    }, 300);
  });
};
