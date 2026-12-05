package dev.potion.ui.playful

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/** La tabla de [ReactionMoment] es la de `protocol/examples/reactions.json` (la fuente única), en inglés. */
class ReactionPhrasesParityTest {
    private val file = File(System.getProperty("potion.protocolExamples") ?: error("falta potion.protocolExamples"), "reactions.json")

    private data class Row(val action: String, val phrases: ReactionPhrases)

    private fun JsonObject.en(key: String): String? = this[key]?.jsonObject?.get("en")?.jsonPrimitive?.content

    @Test fun laTablaCoincideConElJson() {
        val fromJson = Json.parseToJsonElement(file.readText()).jsonObject.getValue("moments").jsonArray.associate { el ->
            val m = el.jsonObject
            val byClass = PLAYFUL_CLASSES.mapNotNull { c -> m.en(c)?.let { c to it } }.toMap()
            m.getValue("id").jsonPrimitive.content to Row(m.getValue("action").jsonPrimitive.content, ReactionPhrases(m.en("off")!!, m.en("base")!!, byClass))
        }
        val fromKotlin = ReactionMoment.entries.associate { it.id to Row(it.action.name, it.phrases) }
        assertEquals(fromJson, fromKotlin)
    }
}
