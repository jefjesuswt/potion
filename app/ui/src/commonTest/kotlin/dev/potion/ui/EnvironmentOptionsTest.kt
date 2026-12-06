package dev.potion.ui

import dev.potion.shared.EnvironmentFilter
import dev.potion.shared.protocol.Card
import dev.potion.shared.protocol.CardStatus
import dev.potion.shared.protocol.SessionState
import dev.potion.shared.protocol.SessionSummary
import dev.potion.ui.environment.cardsInEnvironment
import dev.potion.ui.environment.environmentLabels
import dev.potion.ui.environment.environmentOptions
import dev.potion.ui.environment.inEnvironment
import dev.potion.ui.environment.proposedFolders
import kotlin.test.Test
import kotlin.test.assertEquals

/** Lógica del selector de environment (docs/features/selector-environment.md). */
class EnvironmentOptionsTest {
    private val potion = "/home/user/coding/potion"
    private val kitto = "/home/user/coding/kitto"

    private fun session(id: String, dir: String, env: String?, updated: Long) =
        SessionSummary(id, "kai", dir, id, SessionState.Idle, createdAt = 1, updatedAt = updated, environment = env)

    private fun card(id: String, dir: String, updated: Long, env: String? = null) =
        Card(id, dir, id, "", status = CardStatus.Ready, assignees = emptyList(), evidence = emptyList(), verdicts = emptyList(), comments = emptyList(), createdAt = 1, updatedAt = updated, environment = env)

    private val sessions = listOf(
        session("ada", potion, potion, 30),
        session("worker", "/home/user/.potion/worktrees/potion-kai1", potion, 20),
        session("carrito", kitto, kitto, 10),
    )

    @Test fun opcionesPorRecienteYNoEnvironmentSoloSiHayChatsSinCarpeta() {
        val opts = environmentOptions(sessions, emptyList(), EnvironmentFilter.All)
        assertEquals(listOf("All environments", "potion", "kitto"), opts.map { it.label })
        assertEquals(EnvironmentFilter.Folder(potion), opts[1].filter)

        val withChat = environmentOptions(sessions + session("chat", "/home/user/.potion/chats", null, 5), emptyList(), EnvironmentFilter.All)
        assertEquals(listOf("All environments", "potion", "kitto", "No environment"), withChat.map { it.label })
        assertEquals(EnvironmentFilter.None, withChat.last().filter)
    }

    @Test fun unaTarjetaMasRecienteSubeSuEnvironment() {
        val opts = environmentOptions(sessions, listOf(card("c", kitto, updated = 99)), EnvironmentFilter.All)
        assertEquals(listOf("All environments", "kitto", "potion"), opts.map { it.label })
    }

    @Test fun elElegidoSigueAunqueYaNoTengaNada() {
        val gone = EnvironmentFilter.Folder("/home/user/coding/viejo")
        assertEquals("viejo", environmentOptions(sessions, emptyList(), gone).last().label)
    }

    @Test fun nombresIgualesLlevanLaCarpetaDeArriba() {
        val labels = environmentLabels(listOf("/home/u/coding/potion", "/home/u/old/potion/", "/home/u/kitto"))
        assertEquals(listOf("coding/potion", "old/potion", "kitto"), labels.values.toList())
    }

    @Test fun filtraSesionesYTarjetasYHubAntiguoUsaProjectDir() {
        assertEquals(listOf("ada", "worker"), sessions.inEnvironment(EnvironmentFilter.Folder(potion)).map { it.id })
        assertEquals(listOf("carrito"), sessions.inEnvironment(EnvironmentFilter.Folder(kitto)).map { it.id })
        assertEquals(3, sessions.inEnvironment(EnvironmentFilter.All).size)
        // Sin el campo (hub antiguo): se agrupa por projectDir.
        val legacy = SessionSummary("old", "kai", kitto, "old", SessionState.Idle, createdAt = 1, updatedAt = 1)
        assertEquals(listOf("old"), listOf(legacy).inEnvironment(EnvironmentFilter.Folder(kitto)).map { it.id })
        assertEquals(emptyList(), listOf(legacy).inEnvironment(EnvironmentFilter.None))

        val cards = listOf(card("a", potion, 1), card("w", "/w/potion-kai1", 2, env = potion), card("k", kitto, 3))
        assertEquals(listOf("a", "w"), cards.cardsInEnvironment(EnvironmentFilter.Folder(potion)).map { it.id })
    }

    @Test fun nuevaSesionProponeLaCarpetaDelEnvironment() {
        assertEquals(listOf(potion, kitto), proposedFolders(EnvironmentFilter.Folder(potion), listOf(kitto, potion)))
        assertEquals(listOf(kitto), proposedFolders(EnvironmentFilter.All, listOf(kitto)))
        assertEquals(listOf(kitto), proposedFolders(EnvironmentFilter.None, listOf(kitto)))
    }

    @Test fun elCodigoGuardadoVuelveAlMismoFiltro() {
        listOf(EnvironmentFilter.All, EnvironmentFilter.None, EnvironmentFilter.Folder(potion)).forEach {
            assertEquals(it, EnvironmentFilter.fromCode(it.code))
        }
        assertEquals(EnvironmentFilter.All, EnvironmentFilter.fromCode(null))
    }
}
