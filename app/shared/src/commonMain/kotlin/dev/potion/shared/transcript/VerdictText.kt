package dev.potion.shared.transcript

import dev.potion.shared.protocol.VerdictValue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Texto final de un revisor partido en lo que dice y su veredicto (docs/features/mensajes-del-sistema.md). */
data class VerdictText(val text: String, val verdict: VerdictValue, val reason: String)

/**
 * Si [text] termina en un objeto JSON con `verdict` PASS/FAIL/BLOCKED (suelto o en un bloque ```json,
 * con solo espacios detrás), lo separa del texto. Si no es un veredicto o no está al final, null.
 */
fun parseVerdict(text: String): VerdictText? {
    if ("\"verdict\"" !in text) return null
    val body = text.trimEnd()
    if (body.endsWith("```")) {
        val inner = body.removeSuffix("```")
        val open = inner.lastIndexOf("```")
        if (open < 0) return null
        val obj = parseObject(inner.substring(open + 3).removePrefix("json").trim()) ?: return null
        return toVerdict(inner.substring(0, open), obj)
    }
    if (!body.endsWith("}")) return null
    // El '{' más a la derecha que abre un objeto completo hasta el final es el del JSON final.
    var i = body.lastIndexOf('{')
    while (i >= 0) {
        parseObject(body.substring(i))?.let { return toVerdict(body.substring(0, i), it) }
        i = body.lastIndexOf('{', i - 1)
    }
    return null
}

private fun parseObject(s: String): JsonObject? = runCatching { Json.parseToJsonElement(s) as? JsonObject }.getOrNull()

private fun toVerdict(before: String, obj: JsonObject): VerdictText? {
    val value = (obj["verdict"] as? JsonPrimitive)?.takeIf { it.isString }?.content
    val verdict = VerdictValue.entries.firstOrNull { it.name == value } ?: return null
    val reason = (obj["reason"] as? JsonPrimitive)?.takeIf { it.isString }?.content.orEmpty()
    return VerdictText(before.trim(), verdict, reason)
}
