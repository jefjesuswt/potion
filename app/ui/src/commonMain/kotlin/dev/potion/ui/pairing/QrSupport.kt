package dev.potion.ui.pairing

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.potion.ui.theme.PotionShapes

class QrMatrix(val size: Int, val dark: BooleanArray)

expect fun encodeQrMatrix(content: String): QrMatrix?

/** En Android devuelve una acción que abre el escáner QR; en escritorio devuelve null. */
@Composable
expect fun rememberQrScanner(onResult: (String) -> Unit): (() -> Unit)?

@Composable
fun QrCodeImage(content: String, modifier: Modifier = Modifier, size: Dp = 200.dp) {
    val matrix = remember(content) { encodeQrMatrix(content) } ?: return
    Box(modifier.background(Color.White, PotionShapes.md).padding(12.dp)) {
        Canvas(Modifier.size(size)) {
            val cell = this.size.width / matrix.size
            for (y in 0 until matrix.size) {
                for (x in 0 until matrix.size) {
                    if (matrix.dark[y * matrix.size + x]) {
                        drawRect(
                            color = Color.Black,
                            topLeft = Offset(x * cell, y * cell),
                            size = Size(cell + 0.5f, cell + 0.5f),
                        )
                    }
                }
            }
        }
    }
}
