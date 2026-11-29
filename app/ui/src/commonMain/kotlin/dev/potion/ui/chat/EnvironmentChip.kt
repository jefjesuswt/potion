package dev.potion.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.potion.shared.protocol.WorkspaceChanges
import dev.potion.ui.components.HintTooltip
import dev.potion.ui.components.PotionIcons
import dev.potion.ui.environment.isNoEnvironment
import dev.potion.ui.theme.Potion
import dev.potion.ui.theme.PotionShapes

/** Etiqueta de entorno del pie del compositor: carpeta, rama git y marca de worktree (docs/features/pie-del-compositor.md). */
data class EnvironmentLabel(
    val folder: String,
    val branch: String? = null,
    val worktree: Boolean = false,
    val noEnvironment: Boolean = false,
)

/** Decide qué mostrar a la izquierda del pie a partir de la carpeta de la sesión y `session.changes`. */
fun environmentLabel(projectDir: String, changes: WorkspaceChanges? = null): EnvironmentLabel {
    val dir = changes?.projectDir?.takeIf { it.isNotBlank() } ?: projectDir
    if (changes?.chat == true || isNoEnvironment(dir)) return EnvironmentLabel(folder = "No environment", noEnvironment = true)
    val folder = dir.trimEnd('/', '\\').substringAfterLast('/').substringAfterLast('\\').ifEmpty { dir }
    val branch = if (changes?.isGit == true) changes.branch?.takeIf { it.isNotBlank() } else null
    val worktree = changes?.isGit == true && changes.worktree == true
    return EnvironmentLabel(folder = folder, branch = branch, worktree = worktree)
}

/**
 * Chip informativo de entorno a la izquierda del pie del compositor.
 * En modo [compact] (siempre en móvil y en escritorio estrecho) muestra solo iconos;
 * el nombre y la rama aparecen en el tooltip (escritorio) o al mantener pulsado (móvil).
 */
@Composable
fun EnvironmentChip(env: EnvironmentLabel, compact: Boolean, modifier: Modifier = Modifier) {
    val c = Potion.colors
    Row(
        modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (compact) 2.dp else 6.dp),
    ) {
        EnvItem(
            icon = PotionIcons.Folder,
            label = env.folder,
            tipText = env.folder,
            tag = "env_folder",
            tipTag = "env_folder_tip",
            compact = compact,
            textColor = if (env.noEnvironment) c.muted else c.fg,
            iconTint = c.muted,
        )
        env.branch?.let { branch ->
            EnvItem(
                icon = PotionIcons.GitBranch,
                label = branch,
                tipText = branch,
                tag = "env_branch",
                tipTag = "env_branch_tip",
                compact = compact,
                textColor = c.muted,
                iconTint = c.muted,
            )
        }
        if (env.worktree) {
            EnvItem(
                icon = PotionIcons.Worktree,
                label = null,
                tipText = "Worktree",
                tag = "env_worktree",
                tipTag = "env_worktree_tip",
                compact = true,
                textColor = c.muted,
                iconTint = c.muted,
            )
        }
    }
}

@Composable
private fun EnvItem(
    icon: ImageVector,
    label: String?,
    tipText: String,
    tag: String,
    tipTag: String,
    compact: Boolean,
    textColor: Color,
    iconTint: Color,
) {
    HintTooltip(
        text = tipText,
        tipTag = tipTag,
        modifier = Modifier
            .testTag(tag)
            .clip(PotionShapes.xs)
            .semantics(mergeDescendants = true) { contentDescription = tipText },
    ) {
        Row(
            Modifier.padding(horizontal = if (compact) 5.dp else 4.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, null, Modifier.size(14.dp), tint = iconTint)
            if (!compact && label != null) {
                Spacer(Modifier.width(4.dp))
                Text(
                    label,
                    style = MaterialTheme.typography.labelMedium,
                    color = textColor,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
