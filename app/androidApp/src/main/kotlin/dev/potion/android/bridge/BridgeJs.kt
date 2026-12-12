package dev.potion.android.bridge

/**
 * Puente JS que la WebView recibe en `onPageStarted`, antes de que la web
 * lea `window.potionBridge` (docs/web-migration.md §1.4). Las llamadas
 * asíncronas (dictado, archivos) usan `__potionBridgeDone`; el resto son
 * síncronas contra `PotionAndroid`.
 */
internal const val BRIDGE_JS = """
(function () {
  if (window.potionBridge) return;
  var pending = new Map();
  var next = 0;
  window.__potionBridgeDone = function (id, ok, payload) {
    var p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    if (!ok) { p.reject(new Error(payload || "Bridge error")); return; }
    try { p.resolve(payload ? JSON.parse(payload) : undefined); } catch (e) { p.resolve(payload); }
  };
  function call(method, args) {
    return new Promise(function (resolve, reject) {
      var id = "p" + (++next);
      pending.set(id, { resolve: resolve, reject: reject });
      PotionAndroid[method].apply(PotionAndroid, [id].concat(args));
    });
  }
  window.potionBridge = {
    caps: ["dictate", "notify", "pick_files", "presence", "links", "store"],
    dictate_start: function (params) { return call("dictateStart", [JSON.stringify(params || {})]); },
    dictate_stop: function () { return call("dictateStop", []); },
    pick_files: function (params) { return call("pickFiles", [JSON.stringify(params || {})]); },
    notify: function (payload) { PotionAndroid.notify(JSON.stringify(payload)); return Promise.resolve(); },
    cancel_notification: function (tag) { PotionAndroid.cancelNotification(String(tag)); return Promise.resolve(); },
    set_presence: function (foreground) { PotionAndroid.setPresence(!!foreground); return Promise.resolve(); },
    open_link: function (url) { PotionAndroid.openLink(String(url)); return Promise.resolve(); },
    open_app_settings: function () { PotionAndroid.openAppSettings(); return Promise.resolve(); },
    get_token: function () {
      var token = PotionAndroid.getToken();
      return Promise.resolve(token && token.length ? token : null);
    },
    set_token: function (token) { PotionAndroid.setToken(String(token)); return Promise.resolve(); },
    clear_token: function () { PotionAndroid.clearToken(); return Promise.resolve(); },
    notifications_status: function () { return call("notificationsStatus", []); },
    notifications_enable: function () { PotionAndroid.notificationsEnable(); return Promise.resolve(); },
    notifications_disable: function () { PotionAndroid.notificationsDisable(); return Promise.resolve(); },
    notifications_test: function () { PotionAndroid.notificationsTest(); return Promise.resolve(); },
    notifications_retry: function () { PotionAndroid.notificationsRetry(); return Promise.resolve(); },
    notifications_open_settings: function () { PotionAndroid.notificationsOpenSettings(); return Promise.resolve(); },
    notifications_allow_background: function () { PotionAndroid.notificationsAllowBackground(); return Promise.resolve(); }
  };
})();
"""
