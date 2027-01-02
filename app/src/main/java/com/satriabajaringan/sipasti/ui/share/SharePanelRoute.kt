package com.satriabajaringan.sipasti.ui.share

import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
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
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.paneTitle
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

// Kurva sesuai token gerak di DESIGN.md: cubic-bezier(0.2, 0, 0, 1).
private val PanelEasing = CubicBezierEasing(0.2f, 0f, 0f, 1f)

/** Aksi yang diteruskan SharePanelRoute ke ChatRoute di dalamnya. */
class PanelControls(
    val close: () -> Unit,
    val expand: () -> Unit,
    val headerDrag: Modifier,
)

internal enum class PanelRelease {
    OPEN_APP,
    SETTLE,
    CLOSE,
}

/**
 * Keputusan saat jari dilepas dari panel: buka penuh di aplikasi, kembali ke posisi awal, atau tutup.
 * Tarikan ke atas hanya berlaku kalau dimulai dari jalur atas panel (pegangan atau kepala chat).
 */
internal fun decidePanelRelease(
    hiddenPart: Float,
    expandPx: Float,
    expandThresholdPx: Float,
    velocity: Float,
    fastSwipe: Float,
    allowExpand: Boolean,
): PanelRelease {
    if (hiddenPart > 0f) {
        return if (velocity > fastSwipe || (velocity > -fastSwipe && hiddenPart > 0.25f)) {
            PanelRelease.CLOSE
        } else {
            PanelRelease.SETTLE
        }
    }
    if (
        allowExpand &&
        expandPx > 0f &&
        (velocity < -fastSwipe || (velocity < fastSwipe && expandPx >= expandThresholdPx))
    ) {
        return PanelRelease.OPEN_APP
    }
    return PanelRelease.SETTLE
}

/**
 * Gerakan panel Share: naik saat dibuka, digeser turun untuk menutup, atau ditarik naik ke aplikasi.
 * Tampilannya ada di SharePanel.kt.
 *
 * Bukan ModalBottomSheet dari Material, karena di versi yang dipakai (1.3.1) panel itu bergeser saat keyboard
 * terbuka, dan ikut tertutup kalau jawaban panjang digulung cepat ke atas.
 */
@Composable
fun SharePanelRoute(
    onClosed: () -> Unit,
    onExpanded: () -> Unit,
    content: @Composable (PanelControls) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val density = LocalDensity.current
    val keyboard = LocalSoftwareKeyboardController.current
    val currentOnClosed by rememberUpdatedState(onClosed)
    val currentOnExpanded by rememberUpdatedState(onExpanded)
    val fastSwipe = with(density) { 800.dp.toPx() } // per detik
    val expandThresholdPx = with(density) { 64.dp.toPx() }
    // Sesudah layar diputar, panelnya langsung terbuka tanpa naik lagi.
    var wasOpened by rememberSaveable { mutableStateOf(false) }
    val panel = remember {
        PanelPosition(
            startsOpen = wasOpened,
            fastSwipe = fastSwipe,
            expandThresholdPx = expandThresholdPx,
            animationsEnabled = {
                runCatching {
                    Settings.Global.getFloat(
                        context.contentResolver,
                        Settings.Global.ANIMATOR_DURATION_SCALE,
                        1f,
                    ) != 0f
                }.getOrDefault(true)
            },
            scope = scope,
            onClosed = { currentOnClosed() },
            onExpanded = { currentOnExpanded() },
        )
    }
    val close: () -> Unit = {
        keyboard?.hide()
        panel.close()
    }
    val expand: () -> Unit = {
        keyboard?.hide()
        panel.expand()
    }
    val handleDrag = rememberTopStripDrag(panel)
    val headerDrag = rememberTopStripDrag(panel)
    val controls = remember(panel, keyboard, handleDrag, headerDrag) {
        PanelControls(close = close, expand = expand, headerDrag = headerDrag)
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
                    state = rememberDraggableState { panel.dragBy(it, allowExpand = false) },
                    orientation = Orientation.Vertical,
                    onDragStopped = { velocity -> panel.release(velocity, allowExpand = false) },
                )
                .graphicsLayer { translationY = panel.hiddenPart * size.height },
            topDrag = handleDrag,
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
            expandDp = with(density) { panel.expandPx.toDp() },
            onMaxGapChanged = { panel.maxGapPx = it },
        ),
        content = { content(controls) },
    )
}

/**
 * Mengukur geseran vertikal di koordinat jendela, bukan koordinat lokal, karena tinggi panel ikut
 * berubah selama ditarik ke atas. Ketukan di tombol kepala atau pegangan tetap lewat normal.
 */
@Composable
private fun rememberTopStripDrag(panel: PanelPosition): Modifier {
    val coordsRef = remember { arrayOfNulls<LayoutCoordinates>(1) }
    return remember(panel) {
        Modifier
            .onGloballyPositioned { coordsRef[0] = it }
            .pointerInput(panel) {
                awaitEachGesture {
                    val down = awaitFirstDown(requireUnconsumed = false)
                    val startPos = coordsRef[0]?.takeIf { it.isAttached }?.localToWindow(down.position)
                        ?: down.position
                    var lastPos = startPos
                    var dragging = false
                    var released = false
                    val velocityTracker = VelocityTracker()
                    velocityTracker.addPosition(down.uptimeMillis, startPos)
                    val touchSlop = viewConfiguration.touchSlop

                    try {
                        while (true) {
                            val event = awaitPointerEvent()
                            val change = event.changes.firstOrNull { it.id == down.id } ?: break
                            if (!change.pressed) {
                                if (dragging) {
                                    change.consume()
                                    released = true
                                    panel.release(velocityTracker.calculateVelocity().y, allowExpand = true)
                                }
                                break
                            }
                            val pos = coordsRef[0]?.takeIf { it.isAttached }?.localToWindow(change.position)
                                ?: change.position
                            velocityTracker.addPosition(change.uptimeMillis, pos)
                            if (!dragging) {
                                val totalDx = pos.x - startPos.x
                                val totalDy = pos.y - startPos.y
                                if (abs(totalDy) > touchSlop && abs(totalDy) > abs(totalDx)) {
                                    dragging = true
                                    change.consume()
                                    panel.dragBy(totalDy, allowExpand = true)
                                    lastPos = pos
                                } else if (abs(totalDx) > touchSlop) {
                                    break
                                }
                            } else {
                                val dy = pos.y - lastPos.y
                                if (dy != 0f) {
                                    change.consume()
                                    panel.dragBy(dy, allowExpand = true)
                                }
                                lastPos = pos
                            }
                        }
                    } finally {
                        if (dragging && !released) {
                            panel.release(0f, allowExpand = true)
                        }
                    }
                }
            }
    }
}

/** Letak panel. hiddenPart 0 = terbuka, 1 = di bawah layar. expandPx > 0 = sedang ditarik naik. */
private class PanelPosition(
    startsOpen: Boolean,
    private val fastSwipe: Float,
    private val expandThresholdPx: Float,
    private val animationsEnabled: () -> Boolean,
    private val scope: CoroutineScope,
    private val onClosed: () -> Unit,
    private val onExpanded: () -> Unit,
) {
    var hiddenPart by mutableFloatStateOf(if (startsOpen) 0f else 1f)
        private set
    var expandPx by mutableFloatStateOf(0f)
        private set
    var height = 1
    var maxGapPx = 0f

    private var animation: Job? = null
    private var isLeaving = false

    private val maxExpandPx: Float
        get() = maxOf(maxGapPx, expandThresholdPx * 1.5f)

    fun open() {
        if (isLeaving) return
        moveHiddenTo(0f, durationMillis = 300)
    }

    fun close() {
        if (isLeaving) return
        isLeaving = true
        expandPx = 0f
        moveHiddenTo(1f, durationMillis = 300, onEnd = onClosed)
    }

    fun expand() {
        if (isLeaving) return
        isLeaving = true
        hiddenPart = 0f
        val target = maxGapPx.coerceAtLeast(expandPx)
        moveExpandTo(target, durationMillis = 220, onEnd = onExpanded)
    }

    fun settle() {
        if (isLeaving) return
        if (hiddenPart > 0f) moveHiddenTo(0f, durationMillis = 220)
        if (expandPx > 0f) moveExpandTo(0f, durationMillis = 220)
    }

    /** Mengembalikan jarak yang benar-benar ditempuh panel. distance > 0 ke bawah, < 0 ke atas. */
    fun dragBy(distance: Float, allowExpand: Boolean = false): Float {
        if (isLeaving || distance == 0f) return 0f
        animation?.cancel()
        var remaining = distance
        var consumed = 0f

        if (remaining > 0f) {
            if (expandPx > 0f) {
                val reduce = minOf(expandPx, remaining)
                expandPx -= reduce
                remaining -= reduce
                consumed += reduce
            }
            if (remaining > 0f) {
                val before = hiddenPart
                hiddenPart = (before + remaining / height).coerceIn(0f, 1f)
                consumed += (hiddenPart - before) * height
            }
        } else {
            if (hiddenPart > 0f) {
                val before = hiddenPart
                hiddenPart = (before + remaining / height).coerceIn(0f, 1f)
                val moved = (hiddenPart - before) * height
                remaining -= moved
                consumed += moved
            }
            if (remaining < 0f && allowExpand) {
                val before = expandPx
                expandPx = (before - remaining).coerceIn(0f, maxExpandPx)
                consumed -= (expandPx - before)
            }
        }
        return consumed
    }

    /** Jari diangkat: buka di aplikasi, tutup, atau kembali ke posisi awal. */
    fun release(velocity: Float, allowExpand: Boolean = false) {
        if (isLeaving || (hiddenPart == 0f && expandPx == 0f)) return
        when (
            decidePanelRelease(
                hiddenPart = hiddenPart,
                expandPx = expandPx,
                expandThresholdPx = expandThresholdPx,
                velocity = velocity,
                fastSwipe = fastSwipe,
                allowExpand = allowExpand,
            )
        ) {
            PanelRelease.OPEN_APP -> expand()
            PanelRelease.CLOSE -> close()
            PanelRelease.SETTLE -> settle()
        }
    }

    private fun moveHiddenTo(target: Float, durationMillis: Int, onEnd: () -> Unit = {}) {
        animation?.cancel()
        if (!animationsEnabled()) {
            hiddenPart = target
            onEnd()
            return
        }
        animation = scope.launch {
            animate(
                initialValue = hiddenPart,
                targetValue = target,
                animationSpec = tween(durationMillis = durationMillis, easing = PanelEasing),
            ) { value, _ -> hiddenPart = value }
            onEnd()
        }
    }

    private fun moveExpandTo(target: Float, durationMillis: Int, onEnd: () -> Unit = {}) {
        animation?.cancel()
        if (!animationsEnabled()) {
            expandPx = target
            onEnd()
            return
        }
        animation = scope.launch {
            animate(
                initialValue = expandPx,
                targetValue = target,
                animationSpec = tween(durationMillis = durationMillis, easing = PanelEasing),
            ) { value, _ -> expandPx = value }
            onEnd()
        }
    }
}

/**
 * Membagi geseran jari antara obrolan dan panel. Panel hanya ikut turun kalau obrolannya sudah di paling atas
 * sejak jari mulai menggeser, jadi menggulung jawaban panjang tidak menutup atau memperluas panel tanpa sengaja.
 */
private class ListAndPanelScroll(private val panel: PanelPosition) : NestedScrollConnection {
    private var hasListMoved = false

    override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
        // Panel yang sudah turun sebagian dinaikkan dulu sebelum obrolannya digulung.
        if (source != NestedScrollSource.UserInput || available.y >= 0f || panel.hiddenPart == 0f) return Offset.Zero
        return Offset(0f, panel.dragBy(available.y, allowExpand = false))
    }

    override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
        if (source != NestedScrollSource.UserInput) return Offset.Zero
        if (consumed.y != 0f) hasListMoved = true
        if (available.y <= 0f || hasListMoved) return Offset.Zero
        return Offset(0f, panel.dragBy(available.y, allowExpand = false))
    }

    /** Selalu dipanggil saat jari diangkat. */
    override suspend fun onPreFling(available: Velocity): Velocity {
        hasListMoved = false
        if (panel.hiddenPart == 0f) return Velocity.Zero
        panel.release(available.y, allowExpand = false)
        return available
    }
}
