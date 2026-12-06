package dev.potion.android

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import dev.potion.shared.EndpointStore
import dev.potion.shared.EnvironmentFilter
import dev.potion.shared.EnvironmentFilterStore
import dev.potion.shared.PlayfulMode
import dev.potion.shared.PlayfulModeStore
import dev.potion.shared.ReduceMotionStore
import dev.potion.shared.ThemeMode
import dev.potion.shared.ThemeStore
import dev.potion.shared.client.HubEndpoint
import dev.potion.shared.client.SeqStore

/** El token se guarda cifrado con una clave del Keystore de Android (SPEC §15). */
class KeystoreEndpointStore(context: Context) : EndpointStore {
    private val prefs: SharedPreferences = EncryptedSharedPreferences.create(
        context,
        "potion-hub",
        MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    override fun load(): HubEndpoint? {
        val url = prefs.getString("url", null) ?: return null
        val token = prefs.getString("token", null) ?: return null
        return HubEndpoint(url, token)
    }

    override fun save(endpoint: HubEndpoint) {
        prefs.edit().putString("url", endpoint.url).putString("token", endpoint.token).apply()
    }

    override fun clear() {
        prefs.edit().clear().apply()
    }
}

class PrefsSeqStore(context: Context) : SeqStore {
    private val prefs = context.getSharedPreferences("potion-seq", Context.MODE_PRIVATE)
    override fun load(): Long? = prefs.getLong("lastSeq", -1).takeIf { it >= 0 }
    override fun save(seq: Long) {
        prefs.edit().putLong("lastSeq", seq).apply()
    }
}

class PrefsThemeStore(context: Context) : ThemeStore {
    private val prefs = context.getSharedPreferences("potion-prefs", Context.MODE_PRIVATE)
    override fun load(): ThemeMode = ThemeMode.fromCode(prefs.getString("theme", null))
    override fun save(mode: ThemeMode) {
        prefs.edit().putString("theme", mode.code).apply()
    }
}

class PrefsReduceMotionStore(context: Context) : ReduceMotionStore {
    private val prefs = context.getSharedPreferences("potion-prefs", Context.MODE_PRIVATE)
    override fun load(): Boolean = prefs.getBoolean("reduce_motion", false)
    override fun save(reduced: Boolean) {
        prefs.edit().putBoolean("reduce_motion", reduced).apply()
    }
}

class PrefsPlayfulModeStore(context: Context) : PlayfulModeStore {
    private val prefs = context.getSharedPreferences("potion-prefs", Context.MODE_PRIVATE)
    override fun load(): PlayfulMode = PlayfulMode.fromCode(prefs.getString("playful_mode", null))
    override fun save(mode: PlayfulMode) {
        prefs.edit().putString("playful_mode", mode.code).apply()
    }
}

class PrefsEnvironmentFilterStore(context: Context) : EnvironmentFilterStore {
    private val prefs = context.getSharedPreferences("potion-prefs", Context.MODE_PRIVATE)
    override fun load(): EnvironmentFilter = EnvironmentFilter.fromCode(prefs.getString("environment_filter", null))
    override fun save(filter: EnvironmentFilter) {
        prefs.edit().putString("environment_filter", filter.code).apply()
    }
}
