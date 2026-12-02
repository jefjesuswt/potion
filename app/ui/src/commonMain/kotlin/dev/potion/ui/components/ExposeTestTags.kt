package dev.potion.ui.components

import androidx.compose.ui.Modifier

/** En Android, los test tags de lo que va dentro salen como resource-id (uiautomator); en escritorio no hace nada. */
expect fun Modifier.exposeTestTags(): Modifier
