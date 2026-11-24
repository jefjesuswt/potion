package dev.potion.desktop

import dev.potion.shared.client.HubEndpoint
import java.io.File

internal data class LaunchTarget(
    val configDir: File,
    val explicit: HubEndpoint? = null,
    val discoverHome: String? = null,
)

/** Resuelve a qué hub se conecta la app de escritorio según los flags de arranque (`--potion-home`, `--url`/`--token`). */
internal fun parseLaunchArgs(args: Array<String>, defaultConfigDir: File): LaunchTarget {
    fun flag(name: String): String? {
        val i = args.indexOf(name)
        return if (i >= 0 && i + 1 < args.size) args[i + 1] else null
    }
    val url = flag("--url")
    val token = flag("--token")
    if (!url.isNullOrBlank() && !token.isNullOrBlank()) {
        return LaunchTarget(File(System.getProperty("java.io.tmpdir"), "potion-desktop-adhoc"), explicit = HubEndpoint(url, token))
    }
    val home = flag("--potion-home")
    if (!home.isNullOrBlank()) {
        return LaunchTarget(File(home, ".desktop-config"), discoverHome = home)
    }
    return LaunchTarget(defaultConfigDir)
}

/**
 * En el mismo equipo que el hub no hace falta emparejar: el token está en $POTION_HOME/token
 * y el puerto en config.yaml (7317 por defecto).
 */
object LocalHub {
    fun discover(env: Map<String, String> = System.getenv()): HubEndpoint? {
        val home = File(env["POTION_HOME"] ?: (System.getProperty("user.home") + "/.potion"))
        val token = File(home, "token").takeIf { it.canRead() }?.readText()?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return HubEndpoint("ws://127.0.0.1:${port(File(home, "config.yaml"))}/ws", token)
    }

    internal fun port(config: File): Int =
        config.takeIf { it.canRead() }?.readLines()
            ?.firstNotNullOfOrNull { Regex("""^port:\s*(\d+)\s*(#.*)?$""").find(it.trim())?.groupValues?.get(1)?.toIntOrNull() }
            ?: 7317
}
