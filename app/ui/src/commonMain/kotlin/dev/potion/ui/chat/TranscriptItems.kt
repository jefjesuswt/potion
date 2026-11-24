package dev.potion.ui.chat

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.SessionEvent.TurnEnd.Outcome
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.ui.markdown.MarkdownText
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/** Dibuja un elemento de la conversación. */
@Composable
fun TranscriptRow(item: TranscriptItem) {
    when (item) {
        is TranscriptItem.User -> UserBubble(item)
        is TranscriptItem.Agent -> AgentText(item)
        is TranscriptItem.Tool -> ToolRow(item)
        is TranscriptItem.TurnEnded -> TurnEndRow(item)
        is TranscriptItem.Failure -> FailureRow(item)
    }
}

@Composable
private fun UserBubble(item: TranscriptItem.User) {
    val c = Potion.colors
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
        if (item.mode != Mode.Steer) {
            Text(if (item.mode == Mode.Queue) "Queued" else "Interrupt", style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(end = 6.dp, bottom = 2.dp))
        }
        SelectionContainer {
            MarkdownText(
                item.text,
                color = c.onBubbleMe,
                style = MaterialTheme.typography.bodyLarge,
                fillWidth = false,
                modifier = Modifier.widthIn(max = 560.dp).background(c.bubbleMe, PotionShapes.lg).padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }
    }
}

@Composable
private fun AgentText(item: TranscriptItem.Agent) {
    MarkdownText(
        markdown = item.text,
        style = MaterialTheme.typography.bodyLarge,
        streaming = item.streaming,
        modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
    )
}

/** Fila plegable de herramienta: "Bash · ./gradlew test ›". Al abrirla, el resultado. */
@Composable
private fun ToolRow(item: TranscriptItem.Tool) {
    val c = Potion.colors
    var open by rememberSaveable(item.toolUseId) { mutableStateOf(false) }
    Column(
        Modifier.fillMaxWidth().animateContentSize().clip(PotionShapes.sm)
            .background(c.surface2, PotionShapes.sm)
            .clickable(role = Role.Button, onClickLabel = if (open) "Collapse" else "Show result") { open = !open }
            .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatusDot(
                color = when {
                    item.running -> c.info
                    item.isError -> c.err
                    else -> c.ok
                },
            )
            Text(
                item.summary,
                style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()),
                maxLines = if (open) Int.MAX_VALUE else 1, overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(
                when {
                    item.running -> "running"
                    item.isError -> "error"
                    else -> if (open) "‹" else "›"
                },
                style = MaterialTheme.typography.labelSmall,
            )
        }
        if (open && item.result != null) {
            SelectionContainer {
                Text(
                    item.output ?: item.result!!,
                    style = MaterialTheme.typography.bodySmall.copy(fontFamily = monoFamily(), color = if (item.isError) c.err else c.muted),
                    modifier = Modifier.padding(top = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun TurnEndRow(item: TranscriptItem.TurnEnded) {
    val text = when (item.outcome) {
        Outcome.Success -> "Turn finished"
        Outcome.Interrupted -> "Interrupted"
        Outcome.Error -> "Turn ended with an error"
    }
    val cost = if (item.costUsd > 0) " · " + formatUsd(item.costUsd) else ""
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
        Text(text + cost, style = MaterialTheme.typography.labelSmall)
    }
}

@Composable
private fun FailureRow(item: TranscriptItem.Failure) {
    val c = Potion.colors
    Text(
        "Error: ${item.message}",
        color = c.err,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.fillMaxWidth().background(c.errBg, PotionShapes.sm).padding(12.dp),
    )
}

@Composable
fun StatusDot(color: androidx.compose.ui.graphics.Color, modifier: Modifier = Modifier) {
    Box(modifier.size(8.dp).background(color, CircleShape))
}

/** "$0.12"; por debajo de un céntimo, "<$0.01". */
fun formatUsd(usd: Double): String {
    val cents = kotlin.math.round(usd * 100).toLong()
    if (cents < 1) return "<$0.01"
    return "$" + (cents / 100) + "." + (cents % 100).toString().padStart(2, '0')
}
