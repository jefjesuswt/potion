package dev.potion.ui.environment

import dev.potion.shared.EnvironmentFilter
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.components.folderName

const val ALL_ENVIRONMENTS = "All environments"
const val NO_ENVIRONMENT = "No environment"

fun noSessionsIn(name: String) = "No sessions in $name"

/** Una opción del selector de environment (docs/features/selector-environment.md). */
data class EnvironmentOption(val filter: EnvironmentFilter, val label: String)

/** Lo que necesita el selector: las opciones, la elegida y qué hacer al elegir otra. */
class EnvironmentSelection(val options: List<EnvironmentOption>, val selected: EnvironmentFilter, val onSelect: (EnvironmentFilter) -> Unit) {
    val selectedLabel: String get() = options.firstOrNull { it.filter == selected }?.label ?: ALL_ENVIRONMENTS
}

/**
 * «All environments», luego cada environment con sesiones o tarjetas (el más reciente primero) y «No environment»
 * si hay chats sin carpeta. El elegido sigue en la lista aunque ya no tenga nada.
 */
fun environmentOptions(sessions: List<SessionSummary>, cards: List<Card>, selected: EnvironmentFilter): List<EnvironmentOption> {
    val latest = HashMap<String, Long>()
    fun see(key: String, at: Long) { if (at > (latest[key] ?: Long.MIN_VALUE)) latest[key] = at }
    sessions.forEach { s -> s.environmentKey?.let { see(it, s.updatedAt) } }
    cards.forEach { see(it.environmentKey, it.updatedAt) }
    val folders = latest.entries.sortedByDescending { it.value }.map { it.key } +
        listOfNotNull((selected as? EnvironmentFilter.Folder)?.path?.takeIf { it !in latest })
    val labels = environmentLabels(folders)
    return buildList {
        add(EnvironmentOption(EnvironmentFilter.All, ALL_ENVIRONMENTS))
        folders.forEach { add(EnvironmentOption(EnvironmentFilter.Folder(it), labels.getValue(it))) }
        if (selected == EnvironmentFilter.None || sessions.any { it.environmentKey == null }) add(EnvironmentOption(EnvironmentFilter.None, NO_ENVIRONMENT))
    }
}

/** El nombre de la carpeta; si dos se llaman igual, con la de arriba delante («coding/potion»). */
fun environmentLabels(paths: List<String>): Map<String, String> {
    val count = paths.groupingBy(::folderName).eachCount()
    return paths.associateWith { p ->
        val name = folderName(p)
        if ((count[name] ?: 0) < 2) name
        else {
            val trimmed = p.trimEnd('/', '\\')
            val parent = trimmed.substring(0, maxOf(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')).coerceAtLeast(0))
            "${folderName(parent)}/$name"
        }
    }
}

fun List<SessionSummary>.inEnvironment(filter: EnvironmentFilter): List<SessionSummary> = filter { filter.matches(it.environmentKey) }

fun List<Card>.cardsInEnvironment(filter: EnvironmentFilter): List<Card> = filter { filter.matches(it.environmentKey) }

/** Carpetas que propone «nueva sesión»: con un environment elegido, esa primero. */
fun proposedFolders(filter: EnvironmentFilter, recent: List<String>): List<String> =
    if (filter is EnvironmentFilter.Folder) listOf(filter.path) + (recent - filter.path) else recent
