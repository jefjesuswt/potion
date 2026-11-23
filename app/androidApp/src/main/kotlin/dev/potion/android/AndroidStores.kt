package dev.potion.android

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import dev.potion.shared.EndpointStore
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
