package dev.potion.ui.chat

import dev.potion.ui.components.PillSize
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.components.StatusPill
import dev.potion.ui.components.Tone
import dev.potion.ui.components.Banner
import dev.potion.ui.components.UserBubble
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
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.SessionEvent.TurnEnd.Outcome
import dev.potion.shared.protocol.SessionEvent.UserMessage.Mode
import dev.potion.shared.transcript.GroupedItem
import dev.potion.shared.transcript.ToolGroup
import dev.potion.shared.transcript.ToolKind
import dev.potion.shared.transcript.TranscriptItem
import dev.potion.shared.transcript.parseVerdict
import dev.potion.shared.transcript.readableSummary
import dev.potion.shared.transcript.toolKindOf
import dev.potion.shared.protocol.PersonaSummary
import dev.potion.ui.markdown.MarkdownText
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes
import dev.potion.ui.theme.monoFamily

/** Icono de la tabla tipo → icono (docs/features/herramientas-en-el-chat.md). */
private fun toolKindIcon(kind: ToolKind) = when (kind) {
    ToolKind.Bash -> PotionIcons.Terminal
    ToolKind.Edit -> PotionIcons.Edit
    ToolKind.Read -> PotionIcons.File
    ToolKind.Search -> PotionIcons.Search
    ToolKind.Mcp -> PotionIcons.Plug
    ToolKind.Agent -> PotionIcons.Brain
    ToolKind.Other -> PotionIcons.Layers
}

/** Dibuja un elemento de la conversación. [personas]: para el nombre de otro agente que escribe aquí. */
@Composable
fun TranscriptRow(item: TranscriptItem, personas: List<PersonaSummary> = emptyList()) {
    when (item) {
        is TranscriptItem.User -> when {
            item.from == null -> UserMessage(item)
            item.from!!.isAgent -> AgentMessage(item, personas)
            else -> PotionNotice(item)
        }
        is TranscriptItem.Agent -> AgentText(item)
        is TranscriptItem.Tool -> ToolRow(item)
        is TranscriptItem.TurnEnded -> TurnEndRow(item)
        is TranscriptItem.Failure -> FailureRow(item)
    }
}

@Composable
private fun UserMessage(item: TranscriptItem.User) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
        if (item.mode != Mode.Steer) {
            StatusPill(
                text = if (item.mode == Mode.Queue) "Queued" else "Interrupt",
                tone = if (item.mode == Mode.Queue) Tone.Warn else Tone.Neutral,
                modifier = Modifier.padding(end = 4.dp, bottom = 4.dp),
                size = PillSize.Small,
            )
        }
        UserBubble(item.text, markdown = true)
        if (item.attachments.isNotEmpty()) {
            MessageAttachments(item.attachments, Modifier.padding(top = 6.dp))
        }
    }
}

/** El texto del agente; si el final termina en un veredicto JSON, sale como tarjeta (en streaming, tal cual). */
@Composable
private fun AgentText(item: TranscriptItem.Agent) {
    val verdict = remember(item.text, item.streaming) { if (item.streaming) null else parseVerdict(item.text) }
    val text = verdict?.text ?: item.text
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (text.isNotEmpty()) MarkdownText(
            markdown = text,
            style = MaterialTheme.typography.bodyLarge,
            streaming = item.streaming,
            modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
        )
        verdict?.let { VerdictCard(it) }
    }
}

/** Dibuja un elemento ya plegado: una fila suelta o un grupo de herramientas. */
@Composable
fun GroupedTranscriptRow(block: GroupedItem, personas: List<PersonaSummary> = emptyList()) {
    when (block) {
        is GroupedItem.Single -> TranscriptRow(block.item, personas)
        is GroupedItem.Group -> ToolGroupRow(block.group)
    }
}

/** Fila plegable de herramienta: icono de su tipo con el color del estado + resumen legible. */
@Composable
private fun ToolRow(item: TranscriptItem.Tool) {
    val c = Potion.colors
    var open by rememberSaveable(item.toolUseId) { mutableStateOf(false) }
    val stateColor = when {
        item.running -> c.info
        item.isError -> c.err
        else -> c.ok
    }
    Column(
        Modifier.fillMaxWidth().animateContentSize().clip(PotionShapes.sm)
            .background(c.surface2, PotionShapes.sm)
            .clickable(role = Role.Button, onClickLabel = if (open) "Collapse" else "Show result") { open = !open }
            .padding(horizontal = 12.dp, vertical = 8.dp)
            .testTag("tool_row_${item.toolUseId}"),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(
                toolKindIcon(toolKindOf(item.name)), item.name,
                Modifier.size(14.dp).testTag("tool_icon_${item.toolUseId}"), tint = stateColor,
            )
            Text(
                readableSummary(item.summary),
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
                    modifier = Modifier.padding(top = 6.dp).testTag("tool_output_${item.toolUseId}"),
                )
            }
        }
    }
}

/** Grupo plegable de herramientas del mismo tipo: "Bash · 3 calls". Al abrirlo, una fila por llamada. */
@Composable
private fun ToolGroupRow(group: ToolGroup) {
    val c = Potion.colors
    val first = group.tools.first()
    var open by rememberSaveable(group.key) { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(
            Modifier.fillMaxWidth().animateContentSize().clip(PotionShapes.sm)
                .background(c.surface2, PotionShapes.sm)
                .clickable(role = Role.Button, onClickLabel = if (open) "Collapse" else "Show result") { open = !open }
                .padding(horizontal = 12.dp, vertical = 8.dp)
                .testTag("tool_group_${first.toolUseId}"),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                // El peor estado tiñe todo el grupo (error > en curso > ok): con error, hasta el spinner va en rojo.
                if (group.running) {
                    CircularProgressIndicator(Modifier.size(14.dp), color = if (group.hasError) c.err else c.info, strokeWidth = 2.dp)
                } else {
                    Icon(
                        toolKindIcon(toolKindOf(group.name)), group.name,
                        Modifier.size(14.dp).testTag("tool_group_icon_${first.toolUseId}"),
                        tint = if (group.hasError) c.err else c.ok,
                    )
                }
                Text(
                    "${group.name} · ${group.tools.size} calls",
                    style = MaterialTheme.typography.bodyMedium.copy(fontFamily = monoFamily()),
                    maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    when {
                        group.running -> "running"
                        group.hasError -> "error"
                        else -> if (open) "‹" else "›"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = when {
                        group.hasError -> c.err
                        group.running -> c.info
                        else -> c.muted
                    },
                )
            }
        }
        if (open) {
            group.tools.forEach { ToolRow(it) }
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
    Banner(Tone.Err, text = "Error: ${item.message}")
}

/** "$0.12"; por debajo de un céntimo, "<$0.01". */
fun formatUsd(usd: Double): String {
    val cents = kotlin.math.round(usd * 100).toLong()
    if (cents < 1) return "<$0.01"
    return "$" + (cents / 100) + "." + (cents % 100).toString().padStart(2, '0')
}
