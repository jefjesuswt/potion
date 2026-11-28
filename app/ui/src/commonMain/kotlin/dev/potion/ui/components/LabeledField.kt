package dev.potion.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.Potion

/**
 * Campo de texto con su etiqueta encima (sin [label], solo el campo). Con [max], no deja pasar del tope y
 * muestra cuánto ocupa (la memoria y USER.md tienen tope a propósito). [lines] = 1 es de una línea; con
 * [singleLine] = false crece aunque empiece en una. [password] oculta lo escrito; [readOnly] solo muestra.
 * [fieldModifier] va al campo (p. ej. su test tag).
 */
@Composable
fun LabeledField(
    label: String?,
    value: String,
    placeholder: String = "",
    lines: Int = 1,
    number: Boolean = false,
    max: Int? = null,
    modifier: Modifier = Modifier,
    fieldModifier: Modifier = Modifier,
    singleLine: Boolean = lines == 1,
    password: Boolean = false,
    readOnly: Boolean = false,
    textStyle: TextStyle? = null,
    onChange: (String) -> Unit = {},
) {
    var text by remember(value) { mutableStateOf(value) }
    val style = textStyle ?: LocalTextStyle.current
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        label?.let { Text(it, style = MaterialTheme.typography.labelLarge) }
        OutlinedTextField(
            text, { if (max == null || it.length <= max) { text = it; onChange(it) } },
            placeholder = placeholder.takeIf { it.isNotEmpty() }?.let { p -> { Text(p, Modifier.fillMaxWidth(), textAlign = style.textAlign) } },
            singleLine = singleLine, minLines = lines, readOnly = readOnly, textStyle = style,
            supportingText = max?.let { m -> { Text("${text.length} / $m", color = if (text.length > m * 9 / 10) Potion.colors.warn else Potion.colors.muted) } },
            keyboardOptions = if (number) KeyboardOptions(keyboardType = KeyboardType.Number) else KeyboardOptions.Default,
            visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
            modifier = fieldModifier.fillMaxWidth(),
        )
    }
}
