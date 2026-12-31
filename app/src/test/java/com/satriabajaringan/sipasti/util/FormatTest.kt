package com.satriabajaringan.sipasti.util

import java.time.Instant
import java.time.ZoneOffset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class FormatTest {
    @Test
    fun `harga, rating, dan waktu ditulis cara Indonesia`() {
        assertEquals("Rp565.000", rupiah(565_000))
        assertEquals("4,9 (7.632)", ratingText(4.9, 7632))
        assertEquals("28 Des, 07.05", timeText(1_798_441_500_000, ZoneOffset.UTC))
        assertEquals("1 Jan, 10.05", isoTimeText("2027-01-01T10:05:01Z", ZoneOffset.UTC))
        assertEquals("1 Jan, 10.05", isoTimeText("2027-01-01T10:05:00.000Z", ZoneOffset.UTC))
        assertNull(isoTimeText("bukan waktu", ZoneOffset.UTC))
    }

    @Test
    fun `link diambil dari teks Share`() {
        assertEquals("https://tk.tokopedia.com/ZStLt9VgT/", findLink("Cek di Tokopedia! https://tk.tokopedia.com/ZStLt9VgT/"))
        assertEquals(
            "https://id.shp.ee/Ab12Cd34",
            findLink(
                "Temukan SIMGOT EW300 1DD + 1Planar + 1PZT Driver In Ear Monitor Earphone seharga Rp1.390.461. " +
                    "Dapatkan sekarang juga di Shopee! https://id.shp.ee/Ab12Cd34"
            )
        )
        assertEquals("https://a.id/x", findLink("(lihat https://a.id/x)."))
        assertNull(findLink("tidak ada link"))
    }

    @Test
    fun `pengingat varian hanya muncul untuk produk Tokopedia yang punya varian`() {
        assertEquals(
            "Di Tokopedia, pilih varian DSP USB Type C",
            variantReminder("https://www.tokopedia.com/urbangeeks/moondrop", "DSP USB Type C", "Tokopedia"),
        )
        assertEquals(
            "Di Tokopedia, pilih varian White",
            variantReminder("https://www.tokopedia.com/contoh/mouse", "White", null),
        )
        assertNull(variantReminder("https://www.tokopedia.com/contoh/mouse", null, "Tokopedia"))
        assertNull(variantReminder("https://www.tokopedia.com/contoh/mouse", "   ", "Tokopedia"))
        assertNull(variantReminder("https://shopee.co.id/product/1", "Putih", "Shopee"))
        assertNull(variantReminder("https://tokopedia.com.example.com/item", "Putih", null))
    }

    @Test
    fun `waktu cek kurang dari semenit tampil Dicek barusan lalu berubah jadi jam`() {
        val checkedIso = "2027-01-01T10:05:00.000Z"
        val checkedMillis = Instant.parse(checkedIso).toEpochMilli()

        assertEquals("Dicek barusan", checkedTimeLabel(checkedIso, checkedMillis, ZoneOffset.UTC))
        assertEquals("Dicek barusan", checkedTimeLabel(checkedIso, checkedMillis + 59_999L, ZoneOffset.UTC))
        assertEquals(1L, millisUntilCheckTimeAges(checkedIso, checkedMillis + 59_999L))

        assertEquals("Dicek terakhir 1 Jan, 10.05", checkedTimeLabel(checkedIso, checkedMillis + 60_000L, ZoneOffset.UTC))
        assertEquals("Dicek 1 Jan, 10.05", checkedTimeLabel(checkedIso, checkedMillis + 60_000L, ZoneOffset.UTC, prefix = "Dicek "))
        assertNull(millisUntilCheckTimeAges(checkedIso, checkedMillis + 60_000L))
        assertNull(checkedTimeLabel("bukan waktu", checkedMillis, ZoneOffset.UTC))
    }
}
