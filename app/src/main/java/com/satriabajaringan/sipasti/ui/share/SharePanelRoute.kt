package com.satriabajaringan.sipasti.ui.share

import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/**
 * Gerakan panel Share: naik saat dibuka, digeser, dan turun saat ditutup. Tampilannya ada di SharePanel.kt.
 *
 * Bukan ModalBottomSheet dari Material, karena di versi yang dipakai (1.3.1) panel itu bergeser saat keyboard
 * terbuka, dan ikut tertutup kalau jawaban panjang digulung cepat ke atas.
 */
@Composable
fun SharePanelRoute(onClosed: () -> Unit, content: @Composable (close: () -> Unit) -> Unit) {
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    val currentOnClosed by rememberUpdatedState(onClosed)
    val fastSwipe = with(LocalDensity.current) { 800.dp.toPx() } // per detik
    // Sesudah layar diputar, panelnya langsung terbuka tanpa naik lagi.
    var wasOpened by rememberSaveable { mutableStateOf(false) }
    val panel = remember {
        PanelPosition(startsOpen = wasOpened, fastSwipe, scope) { currentOnClosed() }
    }
    val close: () -> Unit = {
        keyboard?.hide()
        panel.close()
    }

    LaunchedEffect(Unit) {
        if (!wasOpened) panel.open()
        wasOpened = true
    }
    // Kalau keyboard terbuka, Android menutup keyboard-nya dulu sebelum sampai ke sini.
    BackHandler(onBack = close)

    SharePanel(
        motion = PanelMotion(
            dimming = Modifier
                .graphicsLayer { alpha = 1f - panel.hiddenPart }
                .pointerInput(Unit) { detectTapGestures { close() } },
            panel = Modifier
                .onSizeChanged { panel.height = it.height }
                .semantics { paneTitle = "SiPasti" }
                .nestedScroll(remember(panel) { ListAndPanelScroll(panel) })
                .draggable(
                    state = rememberDraggableState { panel.dragBy(it) },
                    orientation = Orientation.Vertical,
                    onDragStopped = { velocity -> panel.release(velocity) },
                )
                .graphicsLayer { translationY = panel.hiddenPart * size.height },
            handle = Modifier
                .clickable(
                    interactionSource = null,
                    indication = null,
                    onClickLabel = "Tutup",
                    role = Role.Button,
                    onClick = close,
                )
                // Dibacakan TalkBack.
                .semantics { contentDescription = "Tutup panel" },
        ),
        content = { content(close) },
    )
}

/** Letak panel. hiddenPart 0 = terbuka penuh, 1 = seluruhnya di bawah layar. */
private class PanelPosition(
    startsOpen: Boolean,
    private val fastSwipe: Float,
    private val scope: CoroutineScope,
    private val onClosed: () -> Unit,
) {
    var hiddenPart by mutableFloatStateOf(if (startsOpen) 0f else 1f)
        private set
    var height = 1

    private var animation: Job? = null
    private var isClosing = false

    fun open() = moveTo(0f)

    fun close() {
        if (isClosing) return
        isClosing = true
        moveTo(1f, onEnd = onClosed)
    }

    /** Mengembalikan jarak yang benar-benar ditempuh panel. */
    fun dragBy(distance: Float): Float {
        if (isClosing) return 0f
        animation?.cancel()
        val before = hiddenPart
        hiddenPart = (before + distance / height).coerceIn(0f, 1f)
        return (hiddenPart - before) * height
    }

    /** Jari diangkat: tutup kalau digeser cukup jauh atau cepat, kalau tidak kembali terbuka. */
    fun release(velocity: Float) {
        if (isClosing || hiddenPart == 0f) return
        if (velocity > fastSwipe || (velocity > -fastSwipe && hiddenPart > 0.25f)) close() else open()
    }

    private fun moveTo(target: Float, onEnd: () -> Unit = {}) {
        animation?.cancel()
        animation = scope.launch {
            animate(hiddenPart, target, animationSpec = tween(300)) { value, _ -> hiddenPart = value }
            onEnd()
        }
    }
}

/**
 * Membagi geseran jari antara obrolan dan panel. Panel hanya ikut turun kalau obrolannya sudah di paling atas
 * sejak jari mulai menggeser, jadi menggulung jawaban panjang tidak menutup panel tanpa sengaja.
 */
private class ListAndPanelScroll(private val panel: PanelPosition) : NestedScrollConnection {
    private var hasListMoved = false

    override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
        // Panel yang sudah turun sebagian dinaikkan dulu sebelum obrolannya digulung.
        if (source != NestedScrollSource.UserInput || available.y >= 0f || panel.hiddenPart == 0f) return Offset.Zero
        return Offset(0f, panel.dragBy(available.y))
    }

    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        if (source != NestedScrollSource.UserInput) return Offset.Zero
        if (consumed.y != 0f) hasListMoved = true
        if (available.y <= 0f || hasListMoved) return Offset.Zero
        return Offset(0f, panel.dragBy(available.y))
    }

    /** Selalu dipanggil saat jari diangkat. */
    override suspend fun onPreFling(available: Velocity): Velocity {
        hasListMoved = false
        if (panel.hiddenPart == 0f) return Velocity.Zero
        panel.release(available.y)
        return available
    }
}
