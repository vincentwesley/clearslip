// Asks the service worker to inject cosmetic CSS for this frame. Never reads or touches the page.
const send = (m: object): void => void chrome.runtime.sendMessage(m).catch(() => undefined);
if ((document as { prerendering?: boolean }).prerendering) {
  // Chrome is loading this page ahead of a click, inside the tab of another page. The worker can't tell from the tab which site it
  // is, so this says so, and says when the page is really shown.
  send({ type: "cosmetic", page: [...location.ancestorOrigins].at(-1) ?? location.href });
  if (window === top) document.addEventListener("prerenderingchange", () => send({ type: "shown" }), { once: true });
} else send({ type: "cosmetic" });
// A back/forward-cache restore never re-requests the page, so tell the worker to reset this tab's receipt (top frame only).
addEventListener("pageshow", (e) => {
  if (e.isTrusted && e.persisted && window === top) send({ type: "bfcacheRestore", url: location.href });
});
