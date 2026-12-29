package com.satriabajaringan.sipasti.ui.onboarding

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import kotlinx.coroutines.delay

private val OnboardingSteps = listOf(
    "Buka barang di Tokopedia atau Shopee",
    "Tekan Share, pilih SiPasti",
    "Tanya apa saja, bisa sampai tiga barang",
)

// Kurva sesuai token gerak di DESIGN.md: cubic-bezier(0.2, 0, 0, 1)
private val OnboardingEasing = CubicBezierEasing(0.2f, 0f, 0f, 1f)

/** Satu layar yang menjelaskan tombol Share. Tampil sekali, dan bisa dibuka lagi dari Pengaturan. */
@Composable
fun OnboardingScreen(onDone: () -> Unit) {
    val animationsEnabled = rememberAnimationsEnabled()
    val density = LocalDensity.current
    val headerOffsetPx = with(density) { 12.dp.toPx() }
    val stepOffsetPx = with(density) { 10.dp.toPx() }
    val buttonOffsetPx = with(density) { 12.dp.toPx() }

    // Ritme baca bertahap (Opsi B) dengan durasi gerak halus 300ms (DESIGN.md).
    // Header: 0..300ms | Tombol Mulai: 300..600ms (muncul awal agar user tidak menunggu)
    // Langkah 1: 800..1100ms | Langkah 2: 1650..1950ms | Langkah 3: 2500..2800ms
    // Logo pulse + miring tipis 1x: 2800..3170ms (150ms naik + 220ms balik)
    val headerProgress = rememberEntranceProgress(
        delayMillis = 0,
        durationMillis = 300,
        enabled = animationsEnabled,
    )
    val buttonProgress = rememberEntranceProgress(
        delayMillis = 300,
        durationMillis = 300,
        enabled = animationsEnabled,
    )
    val logoAccent = rememberLogoAccent(
        delayMillis = 2800,
        enabled = animationsEnabled,
    )

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
    ) { innerPadding ->
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            val minScreenHeight = maxHeight
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = minScreenHeight)
                        .padding(horizontal = 20.dp, vertical = 24.dp),
                    verticalArrangement = Arrangement.SpaceBetween,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Spacer(modifier = Modifier.height(8.dp))

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .graphicsLayer {
                                    alpha = headerProgress.value
                                    translationY = (1f - headerProgress.value) * headerOffsetPx
                                },
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            // TODO(T-002): ganti ikon dengan drawable logo tas bercentang dari T-002 setelah di-merge.
                            Surface(
                                modifier = Modifier
                                    .size(76.dp)
                                    .graphicsLayer {
                                        val s = 1f + (0.08f * logoAccent.value)
                                        scaleX = s
                                        scaleY = s
                                        rotationZ = -6f * logoAccent.value
                                    },
                                shape = RoundedCornerShape(20.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        painter = painterResource(id = R.drawable.ic_launcher_foreground),
                                        contentDescription = "Logo SiPasti",
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(56.dp),
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(20.dp))

                            Text(
                                text = "SiPasti",
                                style = MaterialTheme.typography.headlineMedium,
                                fontWeight = FontWeight.ExtraBold,
                                color = MaterialTheme.colorScheme.onBackground,
                                textAlign = TextAlign.Center,
                            )

                            Spacer(modifier = Modifier.height(8.dp))

                            Text(
                                text = "Cek dulu cocoknya, baru checkout.",
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                textAlign = TextAlign.Center,
                            )
                        }

                        Spacer(modifier = Modifier.height(32.dp))

                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(20.dp),
                            color = MaterialTheme.colorScheme.surfaceContainerLowest,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(20.dp),
                            ) {
                                OnboardingSteps.forEachIndexed { index, text ->
                                    val stepProgress = rememberEntranceProgress(
                                        delayMillis = 800 + (index * 850),
                                        durationMillis = 300,
                                        enabled = animationsEnabled,
                                    )
                                    OnboardingStepRow(
                                        number = index + 1,
                                        text = text,
                                        isLast = index == OnboardingSteps.lastIndex,
                                        modifier = Modifier.graphicsLayer {
                                            alpha = stepProgress.value
                                            translationY = (1f - stepProgress.value) * stepOffsetPx
                                        },
                                    )
                                }
                            }
                        }
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 24.dp)
                            .graphicsLayer {
                                alpha = buttonProgress.value
                                translationY = (1f - buttonProgress.value) * buttonOffsetPx
                            },
                    ) {
                        Button(
                            onClick = onDone,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 52.dp),
                            shape = RoundedCornerShape(28.dp),
                            contentPadding = PaddingValues(horizontal = 24.dp, vertical = 14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ),
                        ) {
                            Text(
                                text = "Mulai",
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OnboardingStepRow(
    number: Int,
    text: String,
    isLast: Boolean,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Min)
            .semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(16.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Column(
            modifier = Modifier
                .width(32.dp)
                .fillMaxHeight(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Surface(
                modifier = Modifier.size(32.dp),
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primaryContainer,
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text(
                        text = number.toString(),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            if (!isLast) {
                Box(
                    modifier = Modifier
                        .padding(vertical = 4.dp)
                        .width(2.dp)
                        .weight(1f)
                        .background(
                            color = MaterialTheme.colorScheme.outlineVariant,
                            shape = RoundedCornerShape(1.dp),
                        ),
                )
            }
        }
        Text(
            text = text,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = Modifier
                .weight(1f)
                .padding(top = 4.dp, bottom = if (isLast) 0.dp else 20.dp)
                .heightIn(min = if (isLast) 0.dp else 48.dp),
        )
    }
}

@Composable
private fun rememberAnimationsEnabled(): Boolean {
    if (LocalInspectionMode.current) return false
    val context = LocalContext.current
    return remember(context) {
        runCatching {
            Settings.Global.getFloat(
                context.contentResolver,
                Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            ) != 0f
        }.getOrDefault(true)
    }
}

@Composable
private fun rememberEntranceProgress(
    delayMillis: Int,
    durationMillis: Int,
    enabled: Boolean,
): Animatable<Float, *> {
    val progress = remember(enabled) {
        Animatable(if (enabled) 0f else 1f)
    }
    LaunchedEffect(enabled) {
        if (!enabled) {
            progress.snapTo(1f)
            return@LaunchedEffect
        }
        if (delayMillis > 0) delay(delayMillis.toLong())
        progress.animateTo(
            targetValue = 1f,
            animationSpec = tween(
                durationMillis = durationMillis,
                easing = OnboardingEasing,
            ),
        )
    }
    return progress
}

@Composable
private fun rememberLogoAccent(
    delayMillis: Int,
    enabled: Boolean,
): Animatable<Float, *> {
    val accent = remember(enabled) { Animatable(0f) }
    LaunchedEffect(enabled) {
        if (!enabled) {
            accent.snapTo(0f)
            return@LaunchedEffect
        }
        delay(delayMillis.toLong())
        accent.animateTo(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 150, easing = OnboardingEasing),
        )
        accent.animateTo(
            targetValue = 0f,
            animationSpec = tween(durationMillis = 220, easing = OnboardingEasing),
        )
    }
    return accent
}

@Preview(name = "Default", showBackground = true)
@Composable
private fun OnboardingScreenPreview() {
    SiPastiTheme(darkTheme = true) { OnboardingScreen(onDone = {}) }
}

@Preview(name = "Font 200%", fontScale = 2f, showBackground = true)
@Composable
private fun OnboardingScreenLargeFontPreview() {
    SiPastiTheme(darkTheme = true) { OnboardingScreen(onDone = {}) }
}

@Preview(name = "Landscape", widthDp = 740, heightDp = 360, showBackground = true)
@Composable
private fun OnboardingScreenLandscapePreview() {
    SiPastiTheme(darkTheme = true) { OnboardingScreen(onDone = {}) }
}
