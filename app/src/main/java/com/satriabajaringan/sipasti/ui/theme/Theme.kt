package com.satriabajaringan.sipasti.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable

private val SiPastiDarkColorScheme = darkColorScheme(
    primary = SkyPrimary,
    onPrimary = DeepOnPrimary,
    primaryContainer = NavyPrimaryContainer,
    onPrimaryContainer = IceOnPrimaryContainer,
    secondary = MintOnSecondaryContainer,
    onSecondary = TealSecondaryContainer,
    secondaryContainer = TealSecondaryContainer,
    onSecondaryContainer = MintOnSecondaryContainer,
    tertiary = SkyPrimary,
    onTertiary = DeepOnPrimary,
    tertiaryContainer = NavyPrimaryContainer,
    onTertiaryContainer = IceOnPrimaryContainer,
    background = DeepBackground,
    onBackground = IceOnSurface,
    surface = DeepBackground,
    onSurface = IceOnSurface,
    surfaceVariant = SurfaceDefault,
    onSurfaceVariant = SoftOnSurfaceVariant,
    surfaceDim = DeepBackground,
    surfaceBright = SurfaceHigh,
    surfaceContainerLowest = SurfaceLowest,
    surfaceContainerLow = SurfaceLow,
    surfaceContainer = SurfaceDefault,
    surfaceContainerHigh = SurfaceHigh,
    surfaceContainerHighest = SurfaceHigh,
    outline = OutlineBlue,
    outlineVariant = OutlineVariantBlue,
    inverseSurface = IceOnSurface,
    inverseOnSurface = DeepBackground,
    inversePrimary = InversePrimaryBlue,
    scrim = ScrimDark,
    error = ErrorRed,
    onError = OnErrorDark,
    errorContainer = ErrorContainerDark,
    onErrorContainer = OnErrorContainerLight,
)

private val DefaultExtraColors = SiPastiExtraColors()

val MaterialTheme.sipastiColors: SiPastiExtraColors
    @Composable
    @ReadOnlyComposable
    get() = LocalSiPastiColors.current

@Composable
fun SiPastiTheme(
    @Suppress("UNUSED_PARAMETER") darkTheme: Boolean = true,
    content: @Composable () -> Unit,
) {
    // Selalu gelap walaupun tema sistem HP terang (F-005 / DESIGN.md).
    CompositionLocalProvider(LocalSiPastiColors provides DefaultExtraColors) {
        MaterialTheme(
            colorScheme = SiPastiDarkColorScheme,
            typography = SiPastiTypography,
            shapes = SiPastiShapes,
            content = content,
        )
    }
}
