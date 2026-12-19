// Injected into the hub page before it parses (docs/web-migration.md §1.4).
// Same shape as web/src/bridge/types.ts. In a local hub get_token asks the origin-checked
// IPC command (current token after pairing); a remote hub has no local IPC and uses the boot token.
(function () {
  "use strict";
  if (window.potionBridge) return;

  var hubBase = __POTION_HUB_BASE__;
  var bootToken = __POTION_TOKEN__ || null;
  window.__POTION_HUB_BASE__ = hubBase;

  var invoke = function (cmd, args) {
    return window.__TAURI__.core.invoke(cmd, args);
  };

  var caps = __POTION_CAPS__;
  var hasStore = caps.indexOf("store") !== -1;

  var unavailable = {
    dictate: "voice_unavailable",
    notify: "Desktop notifications are not available yet",
    pick_files: "attach_unsupported",
  };

  var bridge = {
    caps: caps,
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
      // Generic host passthrough (0057 T2): potion://task/<id> -> /task/<id>, legacy card -> /card/<id>.
      var path = String(url).replace(/^potion:\/\//, "");
      if (!path) return Promise.reject(new Error("invalid potion link"));
      window.location.assign("/" + path.replace(/^\/+/, ""));
      return Promise.resolve();
    },
    get_token: function () {
      return hasStore ? invoke("get_token") : Promise.resolve(bootToken);
    },
    set_token: function (token) {
      return invoke("set_token", { token: token }).then(function () {
        bootToken = token;
      });
    },
    clear_token: function () {
      return invoke("clear_token").then(function () {
        bootToken = null;
      });
    },
  };

  Object.defineProperty(window, "potionBridge", {
    value: bridge,
    configurable: false,
    enumerable: true,
    writable: false,
  });
})();
