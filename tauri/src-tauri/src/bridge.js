// Injected into the hub page before it parses (docs/web-migration.md §1.4).
// Same shape as web/src/bridge/types.ts; the stub web keeps the messages for browsers.
(function () {
  "use strict";
  if (window.potionBridge) return;

  var invoke = function (cmd, args) {
    return window.__TAURI__.core.invoke(cmd, args);
  };

  var unavailable = {
    dictate: "voice_unavailable",
    notify: "Desktop notifications are not available yet",
    pick_files: "attach_unsupported",
  };

  var bridge = {
    caps: ["presence", "links", "store"],
    dictate: function () {
      return Promise.reject(new Error(unavailable.dictate));
    },
    notify: function () {
      return Promise.reject(new Error(unavailable.notify));
    },
    pick_files: function () {
      return Promise.reject(new Error(unavailable.pick_files));
    },
    set_presence: function (foreground) {
      return invoke("set_presence", { foreground: !!foreground });
    },
    open_link: function (url) {
      var path = String(url).replace(/^potion:\/\//, "");
      if (!path) return Promise.reject(new Error("invalid potion link"));
      window.location.assign("/" + path.replace(/^\/+/, ""));
      return Promise.resolve();
    },
    get_token: function () {
      return invoke("get_token");
    },
    set_token: function (token) {
      return invoke("set_token", { token: token });
    },
    clear_token: function () {
      return invoke("clear_token");
    },
  };

  Object.defineProperty(window, "potionBridge", {
    value: bridge,
    configurable: false,
    enumerable: true,
    writable: false,
  });
})();
