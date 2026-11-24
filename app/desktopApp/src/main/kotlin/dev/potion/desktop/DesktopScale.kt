package dev.potion.desktop

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.floatOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.util.concurrent.TimeUnit

/**
 * Escala de UI en escritorio Linux bajo Hyprland + XWayland.
 * Con `xwayland.force_zero_scaling = true`, XWayland entrega píxeles nativos 1:1 (sin borrosidad),
 * pero OpenJDK 17 ignora escalas fraccionales en Linux (`1.2`, `1.5`). Leer la escala del monitor
 * y aplicarla en `LocalDensity` mantiene el tamaño real del escritorio con render nítido 1:1.
 */
object DesktopScale {
    fun detect(
        env: Map<String, String> = System.getenv(),
        run: (List<String>) -> String? = ::exec,
    ): Float {
        env["POTION_SCALE"]?.toFloatOrNull()?.takeIf { it in 0.5f..4f }?.let { return it }
        if (env["HYPRLAND_INSTANCE_SIGNATURE"].isNullOrBlank()) return 1f
        val option = run(listOf("hyprctl", "getoption", "xwayland:force_zero_scaling")) ?: return 1f
        if (!isZeroScalingEnabled(option)) return 1f
        val monitors = run(listOf("hyprctl", "-j", "monitors")) ?: return 1f
        return focusedMonitorScale(monitors) ?: 1f
    }

    internal fun isZeroScalingEnabled(output: String): Boolean =
        Regex("""(?:bool|int):\s*(true|1)\b""").containsMatchIn(output)

    internal fun focusedMonitorScale(monitorsJson: String): Float? {
        val arr = runCatching { Json.parseToJsonElement(monitorsJson) as? JsonArray }.getOrNull() ?: return null
        val mon = arr.map { it.jsonObject }.firstOrNull { it["focused"]?.jsonPrimitive?.booleanOrNull == true }
            ?: arr.firstOrNull()?.jsonObject
            ?: return null
        return mon["scale"]?.jsonPrimitive?.floatOrNull?.takeIf { it in 0.5f..4f }
    }

    private fun exec(cmd: List<String>): String? = runCatching {
        val proc = ProcessBuilder(cmd).redirectErrorStream(true).start()
        val out = proc.inputStream.bufferedReader().readText()
        if (proc.waitFor(2, TimeUnit.SECONDS) && proc.exitValue() == 0) out else null
    }.getOrNull()
}
