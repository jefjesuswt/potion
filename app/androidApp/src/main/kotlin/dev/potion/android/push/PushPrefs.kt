package dev.potion.android.push

import android.content.Context
import android.content.SharedPreferences

/** Si el usuario activó las notificaciones: el servicio arranca solo (también tras reiniciar). */
class PushPrefs(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("potion-push", Context.MODE_PRIVATE)

    var enabled: Boolean
        get() = prefs.getBoolean("enabled", false)
        set(value) {
            prefs.edit().putBoolean("enabled", value).apply()
        }
}
