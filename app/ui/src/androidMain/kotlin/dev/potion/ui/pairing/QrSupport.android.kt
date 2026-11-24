package dev.potion.ui.pairing

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.runtime.Composable
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions

actual fun encodeQrMatrix(content: String): QrMatrix? = runCatching {
    val hints = mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 0)
    val bitMatrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, 0, 0, hints)
    val n = bitMatrix.width
    val dark = BooleanArray(n * n) { i -> bitMatrix[i % n, i / n] }
    QrMatrix(n, dark)
}.getOrNull()

@Composable
actual fun rememberQrScanner(onResult: (String) -> Unit): (() -> Unit)? {
    val launcher = rememberLauncherForActivityResult(ScanContract()) { res ->
        res.contents?.let(onResult)
    }
    return {
        launcher.launch(
            ScanOptions().apply {
                setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                setPrompt("Scan Potion hub QR")
                setBeepEnabled(false)
                setOrientationLocked(false)
            },
        )
    }
}
