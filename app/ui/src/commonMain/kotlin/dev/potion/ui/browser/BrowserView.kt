package dev.potion.ui.browser

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.potion.shared.data.BrowserRepository
import dev.potion.shared.protocol.BrowserHistoryAction
import dev.potion.shared.protocol.BrowserState
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.PrimaryPill
import dev.potion.ui.components.RoundIconButton
import dev.potion.ui.components.SecondaryPill
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import kotlinx.coroutines.launch

/**
 * Pestaña "Browser" de la sesión: el navegador compartido del proyecto (docs/features/browser.md). Lo que hace
 * el agente se ve en vivo; un toque hace clic, arrastrar desplaza, y el campo de abajo escribe en la página.
 */
@Composable
fun BrowserView(repo: BrowserRepository, modifier: Modifier = Modifier) {
    var state by remember(repo) { mutableStateOf<BrowserState?>(null) }
    var error by remember(repo) { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun run(block: suspend () -> Unit) = scope.launch { runCatching { block() }.onFailure { error = it.message } }

    LaunchedEffect(repo) {
        runCatching { repo.open(start = false) }.onSuccess { state = it }.onFailure { error = it.message }
        repo.states.collect { state = it; error = it.error }
    }

    Column(modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val s = state
        if (s == null || !s.running) {
            Column(Modifier.fillMaxWidth().weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(error ?: s?.error ?: "No browser open for this project.", style = MaterialTheme.typography.bodyMedium, color = Potion.colors.muted)
                PrimaryPill("Open browser", { run { state = repo.open(start = true) } }, Modifier.testTag("browser_start"))
            }
            return@Column
        }
        Toolbar(s, onHistory = { a -> run { repo.history(a) } }, onGo = { url -> run { repo.navigate(url) } })
        if (s.tabs.size > 1) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                s.tabs.forEach { t ->
                    val label = t.title.ifBlank { t.url }.take(24)
                    if (t.targetId == s.activeTargetId) PrimaryPill(label, {}, Modifier.testTag("browser_tab:${t.targetId}"))
                    else SecondaryPill(label, { run { repo.selectTab(t.targetId) } }, Modifier.testTag("browser_tab:${t.targetId}"))
                }
            }
        }
        Box(Modifier.fillMaxWidth().weight(1f).clip(PotionShapes.sm).background(Potion.colors.surface2)) {
            LiveScreen(repo, Modifier.fillMaxSize())
        }
        TypeBar { text, enter -> run { text.forEach { ch -> repo.key(ch.toString(), ch.toString()) }; if (enter) repo.key("Enter") } }
    }
}

@Composable
private fun Toolbar(s: BrowserState, onHistory: (BrowserHistoryAction) -> Unit, onGo: (String) -> Unit) {
    val active = s.tabs.firstOrNull { it.targetId == s.activeTargetId }?.url.orEmpty()
    var url by remember(active) { mutableStateOf(active) }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        RoundIconButton(PotionIcons.Back, "Back", { onHistory(BrowserHistoryAction.Back) }, Modifier.testTag("browser_back"))
        RoundIconButton(PotionIcons.Refresh, "Reload", { onHistory(BrowserHistoryAction.Reload) }, Modifier.testTag("browser_reload"))
        Field(url, { url = it }, "Address or search", Modifier.weight(1f).testTag("browser_url"), KeyboardType.Uri) { onGo(url) }
    }
}

/** Escribir en la página: el teclado del móvil no llega a la imagen, así que el texto va por aquí. */
@Composable
private fun TypeBar(onSend: (String, Boolean) -> Unit) {
    var text by remember { mutableStateOf("") }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Field(text, { text = it }, "Type into the page", Modifier.weight(1f).testTag("browser_type"), KeyboardType.Text) { onSend(text, true); text = "" }
        SecondaryPill("Send", { onSend(text, false); text = "" }, Modifier.testTag("browser_type_send"), enabled = text.isNotEmpty())
    }
}

@Composable
private fun Field(value: String, onChange: (String) -> Unit, placeholder: String, modifier: Modifier, type: KeyboardType, onGo: () -> Unit) {
    val c = Potion.colors
    Box(modifier.background(c.surface2, PotionShapes.pill).padding(horizontal = 14.dp, vertical = 9.dp)) {
        if (value.isEmpty()) Text(placeholder, style = MaterialTheme.typography.bodyMedium, color = c.muted)
        BasicTextField(
            value, onChange, Modifier.fillMaxWidth(), singleLine = true,
            textStyle = MaterialTheme.typography.bodyMedium.copy(color = c.fg), cursorBrush = SolidColor(c.fg),
            keyboardOptions = KeyboardOptions(keyboardType = type, imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { onGo() }),
        )
    }
}
