package com.satriabajaringan.sipasti.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

// Token warna dari docs/design/DESIGN.md
val SkyPrimary = Color(0xFF38BDF8)
val DeepOnPrimary = Color(0xFF041E2E)
val NavyPrimaryContainer = Color(0xFF12315A)
val IceOnPrimaryContainer = Color(0xFFCFEBFF)

val TealSecondaryContainer = Color(0xFF0F2F38)
val MintOnSecondaryContainer = Color(0xFFBDF4EC)

val DeepBackground = Color(0xFF071021)
val IceOnSurface = Color(0xFFEAF3FF)

val SurfaceLowest = Color(0xFF0C1730)
val SurfaceLow = Color(0xFF101F3D)
val SurfaceDefault = Color(0xFF15284A)
val SurfaceHigh = Color(0xFF1B345C)

val SoftOnSurfaceVariant = Color(0xFFB6CAE8)
val MutedOnSurface = Color(0xFF8AA3CA)

val OutlineBlue = Color(0xFF4A679B)
val OutlineVariantBlue = Color(0xFF243A63)

val InversePrimaryBlue = Color(0xFF0369A1)
val ScrimDark = Color(0xFF01050E).copy(alpha = 0.62f)

val ErrorRed = Color(0xFFFFB4AB)
val ErrorContainerDark = Color(0xFF5C1A14)
val OnErrorContainerLight = Color(0xFFFFDAD6)
val OnErrorDark = Color(0xFF410E0B)

val ErrorPanelBg = Color(0xFF4A1F1A)
val ErrorPanelBorderColor = Color(0xFF7A342C)
val SuccessGreen = Color(0xFF7BE8B0)
val RatingStarYellow = Color(0xFFFBBF24)

@Immutable
data class SiPastiExtraColors(
    val onSurfaceMuted: Color = MutedOnSurface,
    val errorPanel: Color = ErrorPanelBg,
    val errorPanelBorder: Color = ErrorPanelBorderColor,
    val success: Color = SuccessGreen,
    val ratingStar: Color = RatingStarYellow,
)

val LocalSiPastiColors = staticCompositionLocalOf { SiPastiExtraColors() }
