package app.veil.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

// Same palette and meaning as the web app:
// green only ever means "stays on this phone", blue only ever means "leaves the phone".
@Immutable
data class VeilColors(
    val local: Color,
    val localBg: Color,
    val cloud: Color,
    val cloudBg: Color,
    val warn: Color,
    val warnBg: Color,
    val curtainPerson: Color,
    val curtainPlace: Color,
    val curtainOther: Color,
    val muted: Color,
)

private val Light = VeilColors(
    local = Color(0xFF1E6B52), localBg = Color(0xFFDCEFE6),
    cloud = Color(0xFF3E55A8), cloudBg = Color(0xFFE3E8F8),
    warn = Color(0xFF7A4A00), warnBg = Color(0xFFFBEFD6),
    curtainPerson = Color(0xFFE9C58A), curtainPlace = Color(0xFFA9CFC4), curtainOther = Color(0xFFBCC7EC),
    muted = Color(0xFF566A67),
)

private val Dark = VeilColors(
    local = Color(0xFF86D3B3), localBg = Color(0xFF173A2F),
    cloud = Color(0xFFAEBCFF), cloudBg = Color(0xFF1E2850),
    warn = Color(0xFFF1CD8A), warnBg = Color(0xFF3A2C10),
    curtainPerson = Color(0xFF6B5128), curtainPlace = Color(0xFF2F5A50), curtainOther = Color(0xFF34407A),
    muted = Color(0xFF9FB3AF),
)

val LocalVeilColors = staticCompositionLocalOf { Light }

@Composable
fun VeilTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val scheme = if (dark) {
        darkColorScheme(
            primary = Color(0xFFCFE7E0), onPrimary = Color(0xFF0F1A19),
            background = Color(0xFF0F1A19), onBackground = Color(0xFFE2ECEA),
            surface = Color(0xFF152321), onSurface = Color(0xFFE2ECEA),
            surfaceVariant = Color(0xFF1C2D2B), onSurfaceVariant = Color(0xFF9FB3AF),
            outline = Color(0xFF39524E), outlineVariant = Color(0xFF263936),
            error = Color(0xFFF3958A),
        )
    } else {
        lightColorScheme(
            primary = Color(0xFF15302E), onPrimary = Color.White,
            background = Color(0xFFF3F6F5), onBackground = Color(0xFF15302E),
            surface = Color.White, onSurface = Color(0xFF15302E),
            surfaceVariant = Color(0xFFE9EFED), onSurfaceVariant = Color(0xFF566A67),
            outline = Color(0xFFB4C4C0), outlineVariant = Color(0xFFD3DDDA),
            error = Color(0xFFA3312A),
        )
    }
    androidx.compose.runtime.CompositionLocalProvider(LocalVeilColors provides if (dark) Dark else Light) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}

object Veil {
    val colors: VeilColors @Composable get() = LocalVeilColors.current
}
