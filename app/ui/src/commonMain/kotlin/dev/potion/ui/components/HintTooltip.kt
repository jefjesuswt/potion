package dev.potion.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import kotlinx.coroutines.launch

/**
 * Tooltip reutilizable para escritorio (al pasar el ratón) y móvil (al mantener pulsado), compatible
 * con un clic normal ([onClick]). Sin [onClick], también se abre al tocar en táctil.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun HintTooltip(
    text: String,
    modifier: Modifier = Modifier,
    tipTag: String? = null,
    onClick: (() -> Unit)? = null,
    onClickLabel: String? = null,
    role: Role? = null,
    content: @Composable () -> Unit,
) {
    val state = rememberTooltipState(isPersistent = true)
    val scope = rememberCoroutineScope()
    TooltipBox(
        positionProvider = TooltipDefaults.rememberTooltipPositionProvider(),
        tooltip = {
            PlainTooltip(modifier = if (tipTag != null) Modifier.testTag(tipTag) else Modifier) {
                Text(text)
            }
        },
        state = state,
        enableUserInput = false,
    ) {
        Box(
            modifier
                .pointerInput(state) {
                    awaitPointerEventScope {
                        while (true) {
                            when (awaitPointerEvent().type) {
                                PointerEventType.Enter -> scope.launch { state.show() }
                                PointerEventType.Exit -> state.dismiss()
                            }
                        }
                    }
                }
                .combinedClickable(
                    role = role,
                    onClickLabel = onClickLabel,
                    onClick = { onClick?.invoke() ?: scope.launch { state.show() } },
                    onLongClick = { scope.launch { state.show() } },
                ),
        ) {
            content()
        }
    }
}
