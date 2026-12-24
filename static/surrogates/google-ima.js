// Clearslip surrogate (MIT): minimal google.ima so video players load, get an ad error and play the content.
(function () {
  var ima = {};
  ima.AdError = function (message, code) { this.message = message; this.code = code; };
  ima.AdError.prototype.getMessage = function () { return this.message; };
  ima.AdError.prototype.getErrorCode = function () { return this.code; };
  ima.AdErrorEvent = function (error) { this.error = error; this.type = ima.AdErrorEvent.Type.AD_ERROR; };
  ima.AdErrorEvent.Type = { AD_ERROR: "adError" };
  ima.AdErrorEvent.prototype.getError = function () { return this.error; };
  ima.AdEvent = { Type: { ALL_ADS_COMPLETED: "allAdsCompleted", CONTENT_PAUSE_REQUESTED: "contentPauseRequested", CONTENT_RESUME_REQUESTED: "contentResumeRequested", LOADED: "loaded", STARTED: "started", COMPLETE: "complete" } };
  ima.AdsManagerLoadedEvent = function () { this.type = ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED; };
  ima.AdsManagerLoadedEvent.Type = { ADS_MANAGER_LOADED: "adsManagerLoaded" };
  ima.AdsManagerLoadedEvent.prototype.getAdsManager = function () { return new ima.AdsManager(); };

  function Emitter() { this.handlers = {}; }
  Emitter.prototype.addEventListener = function (type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); };
  Emitter.prototype.removeEventListener = function (type, fn) {
    this.handlers[type] = (this.handlers[type] || []).filter(function (h) { return h !== fn; });
  };
  Emitter.prototype.emit = function (event) {
    (this.handlers[event.type] || []).slice().forEach(function (h) { h(event); });
  };

  ima.AdsManager = function () { Emitter.call(this); };
  ima.AdsManager.prototype = Object.create(Emitter.prototype);
  ["init", "start", "destroy", "pause", "resume", "resize", "skip", "stop", "setVolume"].forEach(function (m) {
    ima.AdsManager.prototype[m] = function () {};
  });
  ima.AdsManager.prototype.getRemainingTime = function () { return 0; };
  ima.AdsManager.prototype.getVolume = function () { return 0; };

  ima.AdsRequest = function () {};
  ima.AdDisplayContainer = function () {};
  ima.AdDisplayContainer.prototype.initialize = function () {};
  ima.AdDisplayContainer.prototype.destroy = function () {};

  // requestAds reports an ad error asynchronously, which makes a player carry on with its content.
  ima.AdsLoader = function () { Emitter.call(this); };
  ima.AdsLoader.prototype = Object.create(Emitter.prototype);
  ima.AdsLoader.prototype.requestAds = function () {
    var self = this;
    setTimeout(function () { self.emit(new ima.AdErrorEvent(new ima.AdError("No ads available", 1005))); }, 0);
  };
  ima.AdsLoader.prototype.contentComplete = function () {};
  ima.AdsLoader.prototype.destroy = function () {};
  ima.AdsLoader.prototype.getSettings = function () { return ima.settings; };

  ima.ImaSdkSettings = function () {};
  ima.ImaSdkSettings.prototype.setPlayerType = function () {};
  ima.ImaSdkSettings.prototype.setPlayerVersion = function () {};
  ima.ImaSdkSettings.prototype.setLocale = function () {};
  ima.ImaSdkSettings.prototype.setVpaidMode = function () {};
  ima.ImaSdkSettings.VpaidMode = { DISABLED: 0, ENABLED: 1, INSECURE: 2 };
  ima.settings = new ima.ImaSdkSettings();
  ima.ViewMode = { NORMAL: "normal", FULLSCREEN: "fullscreen" };

  var g = (window.google = window.google || {});
  g.ima = ima;
})();
//# sourceURL=<anonymous>
