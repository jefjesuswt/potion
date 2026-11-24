package dev.potion.ui.chat

import dev.potion.shared.data.EnvironmentRepository
import dev.potion.shared.protocol.SlashCommand
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.Suggestion
import dev.potion.ui.components.SuggestionTrigger
import dev.potion.ui.components.fileSuggestion

/**
 * Autocompletado del chat: `@` menciona archivos y carpetas de la carpeta de la sesión, y `/` al principio
 * ofrece los comandos del harness de la persona (Claude, opencode, agy). Sin carpeta, nada que sugerir.
 */
fun chatTriggers(environments: EnvironmentRepository, runtime: String, dir: String?): List<SuggestionTrigger> {
    if (dir == null) return emptyList()
    var commands: List<SlashCommand>? = null // se piden una vez por carpeta y se filtran aquí
    return listOf(
        SuggestionTrigger('@') { q -> environments.files(dir, q).map(::fileSuggestion) },
        SuggestionTrigger('/', atStart = true) { q ->
            val all = commands ?: environments.commands(runtime, dir).also { commands = it }
            rankCommands(all, q).map { Suggestion(it.name, "/" + it.name, it.description, PotionIcons.Terminal) }
        },
    )
}

/** Los que empiezan por lo escrito, luego los que lo contienen. */
fun rankCommands(all: List<SlashCommand>, query: String): List<SlashCommand> {
    val q = query.lowercase()
    return all.filter { it.name.lowercase().startsWith(q) } + all.filter { q in it.name.lowercase() && !it.name.lowercase().startsWith(q) }
}
