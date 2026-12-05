package dev.potion.ui.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import dev.potion.shared.PotionGraph
import dev.potion.shared.protocol.DebateStartPayload
import dev.potion.shared.protocol.PersonaProfile
import dev.potion.ui.components.ActionRunner
import dev.potion.ui.components.LocalActions
import dev.potion.ui.debate.NewDebateContent
import dev.potion.ui.debate.NewDebateSheet
import dev.potion.ui.persona.PersonaEditorContent
import dev.potion.ui.persona.PersonaEditorSheet
import dev.potion.ui.playful.LocalReactions
import dev.potion.ui.playful.ReactionMoment
import dev.potion.ui.playful.Reactions
import dev.potion.ui.theme.Potion

/** Lo que hacen los paneles laterales al terminar: empezar el debate o guardar la persona, y cerrarse. */
private class DrawerActions(
    private val graph: PotionGraph,
    private val nav: WorkspaceNavigator,
    private val actions: ActionRunner,
    private val reactions: Reactions?,
) {
    val startDebate = { payload: DebateStartPayload ->
        actions.run { nav.selection = Selection.Debate(graph.debates.start(payload).id); nav.closeDrawer() }
    }
    val savePersona = { profile: PersonaProfile, create: Boolean ->
        actions.run {
            reactions?.react(ReactionMoment.PersonaSaved, graph.personas.save(profile, create))
            nav.closeDrawer()
        }
    }

    fun loadProfile(id: String?) = id?.let { suspend { graph.personas.profile(it) } }

    fun loadEvals(id: String?) = id?.let { suspend { graph.personas.evals(it) } }
}

/** Escritorio: el panel lateral derecho (crear/editar persona o nuevo debate), sin tapar el espacio con un modal. */
@Composable
internal fun SideDrawerPane(drawer: SideDrawer, graph: PotionGraph, data: WorkspaceData, nav: WorkspaceNavigator) {
    val act = DrawerActions(graph, nav, LocalActions.current, LocalReactions.current)
    Box(Modifier.fillMaxSize().background(Potion.colors.surface)) {
        when (drawer) {
            SideDrawer.NewDebate -> NewDebateContent(data.personas, data.recent, graph.environments, onStart = act.startDebate, onDismiss = nav::closeDrawer, Modifier.fillMaxHeight())
            is SideDrawer.Persona -> PersonaEditorContent(
                load = act.loadProfile(drawer.id),
                models = data.models, onSave = act.savePersona, onDismiss = nav::closeDrawer, modifier = Modifier.fillMaxHeight(), loadEvals = act.loadEvals(drawer.id),
            )
        }
    }
}

/** Móvil: lo mismo, en hoja inferior. */
@Composable
internal fun SideDrawerSheet(drawer: SideDrawer, graph: PotionGraph, data: WorkspaceData, nav: WorkspaceNavigator) {
    val act = DrawerActions(graph, nav, LocalActions.current, LocalReactions.current)
    when (drawer) {
        SideDrawer.NewDebate -> NewDebateSheet(data.personas, data.recent, graph.environments, onStart = act.startDebate, onDismiss = nav::closeDrawer)
        is SideDrawer.Persona -> PersonaEditorSheet(
            load = act.loadProfile(drawer.id),
            models = data.models, onSave = act.savePersona, onDismiss = nav::closeDrawer, loadEvals = act.loadEvals(drawer.id),
        )
    }
}
