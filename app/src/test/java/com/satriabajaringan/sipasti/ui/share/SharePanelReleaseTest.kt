package com.satriabajaringan.sipasti.ui.share

import org.junit.Assert.assertEquals
import org.junit.Test

class SharePanelReleaseTest {
    private val threshold = 192f // ~64dp di density 3x
    private val fastSwipe = 2400f // ~800dp/s di density 3x

    @Test
    fun `tarikan ke atas dari bagian atas panel melewati ambang membuka aplikasi`() {
        assertEquals(
            PanelRelease.OPEN_APP,
            decidePanelRelease(
                hiddenPart = 0f,
                expandPx = threshold,
                expandThresholdPx = threshold,
                velocity = 0f,
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
        assertEquals(
            PanelRelease.OPEN_APP,
            decidePanelRelease(
                hiddenPart = 0f,
                expandPx = threshold + 50f,
                expandThresholdPx = threshold,
                velocity = -100f,
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
    }

    @Test
    fun `sentakan cepat ke atas dari bagian atas panel membuka aplikasi walau jaraknya pendek`() {
        assertEquals(
            PanelRelease.OPEN_APP,
            decidePanelRelease(
                hiddenPart = 0f,
                expandPx = 40f,
                expandThresholdPx = threshold,
                velocity = -(fastSwipe + 1f),
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
    }

    @Test
    fun `tarikan ke atas kurang dari ambang dan tidak cepat kembali ke posisi awal`() {
        assertEquals(
            PanelRelease.SETTLE,
            decidePanelRelease(
                hiddenPart = 0f,
                expandPx = threshold - 1f,
                expandThresholdPx = threshold,
                velocity = -200f,
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
        // Sempat melewati ambang lalu dibatalkan dengan sentakan cepat ke bawah.
        assertEquals(
            PanelRelease.SETTLE,
            decidePanelRelease(
                hiddenPart = 0f,
                expandPx = threshold + 30f,
                expandThresholdPx = threshold,
                velocity = fastSwipe + 1f,
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
    }

    @Test
    fun `tarikan di luar bagian atas panel tidak pernah membuka aplikasi`() {
        assertEquals(
            PanelRelease.SETTLE,
            decidePanelRelease(
                hiddenPart = 0f,
                expandPx = threshold + 80f,
                expandThresholdPx = threshold,
                velocity = -(fastSwipe + 500f),
                fastSwipe = fastSwipe,
                allowExpand = false,
            ),
        )
    }

    @Test
    fun `geser ke bawah menutup panel kalau melewati seperempat atau disentak cepat`() {
        assertEquals(
            PanelRelease.CLOSE,
            decidePanelRelease(
                hiddenPart = 0.26f,
                expandPx = 0f,
                expandThresholdPx = threshold,
                velocity = 0f,
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
        assertEquals(
            PanelRelease.CLOSE,
            decidePanelRelease(
                hiddenPart = 0.1f,
                expandPx = 0f,
                expandThresholdPx = threshold,
                velocity = fastSwipe + 1f,
                fastSwipe = fastSwipe,
                allowExpand = false,
            ),
        )
        assertEquals(
            PanelRelease.SETTLE,
            decidePanelRelease(
                hiddenPart = 0.2f,
                expandPx = 0f,
                expandThresholdPx = threshold,
                velocity = 0f,
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
        // Panel yang sudah turun sebagian lalu disentak cepat ke atas hanya kembali terbuka, tidak langsung pindah.
        assertEquals(
            PanelRelease.SETTLE,
            decidePanelRelease(
                hiddenPart = 0.3f,
                expandPx = 0f,
                expandThresholdPx = threshold,
                velocity = -(fastSwipe + 1f),
                fastSwipe = fastSwipe,
                allowExpand = true,
            ),
        )
    }
}
