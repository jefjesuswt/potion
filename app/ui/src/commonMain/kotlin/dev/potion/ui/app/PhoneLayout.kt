package dev.potion.ui.app

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.IntOffset
import dev.potion.shared.PotionGraph
import dev.potion.shared.client.ConnectionState
import dev.potion.ui.sessions.MobileHome
import dev.potion.ui.terminal.BackgroundTasksSection
import dev.potion.ui.theme.Potion

/** Móvil: la portada ([MobileHome]) y, encima, la pantalla elegida, que entra por la derecha. Paneles en hoja inferior. */
@Composable
internal fun PhoneLayout(graph: PotionGraph, data: WorkspaceData, nav: WorkspaceNavigator, connection: ConnectionState) {
    nav.drawer?.let { SideDrawerSheet(it, graph, data, nav) }
    if (nav.selection != null) BackHandlerCompat { nav.back() }
    // Una pantalla nueva entra por la derecha; la de debajo se desplaza un 30 % (motion del diseño).
    AnimatedContent(nav.selection, transitionSpec = { push(forward = targetState != null) }, contentKey = { it == null }) { sel ->
        if (sel != null) MainPane(sel, nav::back, graph, data, nav, connection, wide = false)
        // Portada del móvil (como Grok Bot): lo pendiente en píldoras; el resto, en Settings.
        else MobileHome(
            data.home, nav.homeActions(), nav.search, { nav.search = it },
            attention = { AttentionStrip(data.badges, nav::pick) }, fab = { BoardFab(data.badges.toConfirm, { nav.pick(NavItem.Board) }) },
            onSettings = { nav.pick(NavItem.Settings) },
            onArtifacts = { nav.pick(NavItem.Artifacts) },
            modifier = Modifier.screenInsets(Potion.colors.bg),
            tasks = { BackgroundTasksSection(graph.tasks, graph.sessions) },
            onRoutines = { nav.pick(NavItem.Routines) },
            onLooseSessions = { nav.pick(NavItem.Sessions) },
            environments = data.environments,
        )
    }
}

private fun <S> AnimatedContentTransitionScope<S>.push(forward: Boolean): ContentTransform {
    val t = tween<IntOffset>(260)
    return if (forward) (slideInHorizontally(t) { it } togetherWith slideOutHorizontally(t) { -it * 3 / 10 } + fadeOut(tween(260), 0.6f))
    else (slideInHorizontally(t) { -it * 3 / 10 } + fadeIn(tween(260), 0.6f) togetherWith slideOutHorizontally(t) { it }).apply { targetContentZIndex = -1f }
}
