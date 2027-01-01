// Clearslip surrogate (MIT): minimal window.googletag so pages that call it do not break.
(function () {
  var self = function () { return stub; };
  // A chainable object: every method is a no-op that returns the same object.
  var stub = new Proxy(self, {
    get: function (_t, name) {
      if (name === "then") return undefined;
      if (name === "getSlotElementId" || name === "getAdUnitPath") return function () { return ""; };
      return self;
    },
  });
  var g = (window.googletag = window.googletag || {});
  var queued = g.cmd || [];
  g.apiReady = true;
  g.pubadsReady = true;
  g.cmd = {
    push: function () {
      for (var i = 0; i < arguments.length; i++) {
        try { if (typeof arguments[i] === "function") arguments[i](); } catch (e) { console.error(e); }
      }
      return 0;
    },
  };
  g.pubads = function () { return stub; };
  g.companionAds = function () { return stub; };
  g.content = function () { return stub; };
  g.defineSlot = function () { return stub; };
  g.defineOutOfPageSlot = function () { return stub; };
  g.destroySlots = function () { return true; };
  g.disablePublisherConsole = function () {};
  g.display = function () {};
  g.enableServices = function () {};
  g.getVersion = function () { return ""; };
  g.sizeMapping = function () { return stub; };
  g.setAdIframeTitle = function () {};
  if (Array.isArray(queued)) g.cmd.push.apply(g.cmd, queued);
})();
//# sourceURL=<anonymous>
