package dev.potion.ui

import dev.potion.shared.client.ConnectionState
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.ui.chat.EnvironmentLabel
import dev.potion.ui.chat.environmentLabel
import dev.potion.ui.settings.hubVersionLabel
import kotlin.test.Test
import kotlin.test.assertEquals

class EnvironmentLabelTest {
    @Test fun repoGitEnMain() {
        val changes = WorkspaceChanges("/home/u/potion", isGit = true, branch = "main", worktree = false)
        assertEquals(EnvironmentLabel(folder = "potion", branch = "main", worktree = false, noEnvironment = false), environmentLabel("/home/u/potion", changes))
    }

    @Test fun worktreeDeTarjeta() {
        val changes = WorkspaceChanges("/home/u/.potion/worktrees/c1", isGit = true, branch = "potion/c1", worktree = true)
        assertEquals(EnvironmentLabel(folder = "c1", branch = "potion/c1", worktree = true, noEnvironment = false), environmentLabel("/home/u/.potion/worktrees/c1", changes))
    }

    @Test fun carpetaSinGit() {
        val changes = WorkspaceChanges("/home/u/notes", isGit = false, branch = null, worktree = false)
        assertEquals(EnvironmentLabel(folder = "notes", branch = null, worktree = false, noEnvironment = false), environmentLabel("/home/u/notes", changes))
    }

    @Test fun elHubDiceQueEsSoloChatAunqueNoEsteEnPuntoPotion() {
        val changes = WorkspaceChanges("/srv/potion-home/chats", isGit = false, chat = true)
        assertEquals(EnvironmentLabel(folder = "No environment", noEnvironment = true), environmentLabel("/srv/potion-home/chats", changes))
    }

    @Test fun sinEntorno() {
        assertEquals(EnvironmentLabel(folder = "No environment", noEnvironment = true), environmentLabel("/home/u/.potion/chats"))
        assertEquals(EnvironmentLabel(folder = "No environment", noEnvironment = true), environmentLabel("/home/u/.potion/chats/s1"))
        assertEquals(EnvironmentLabel(folder = "No environment", noEnvironment = true), environmentLabel(""))
    }

    @Test fun antesDeCargarChangesMuestraLaCarpeta() {
        assertEquals(EnvironmentLabel(folder = "potion", branch = null, worktree = false), environmentLabel("/home/u/potion", null))
    }

    @Test fun versionDelHubUsaPotionVersionSiViene() {
        assertEquals("Potion 0.1.0", hubVersionLabel(ConnectionState.Connected("0.26.0", "0.1.0")))
        assertEquals("v0.26.0", hubVersionLabel(ConnectionState.Connected("0.26.0", null)))
        assertEquals("v0.26.0", hubVersionLabel(ConnectionState.Connected("0.26.0", "")))
    }
}
