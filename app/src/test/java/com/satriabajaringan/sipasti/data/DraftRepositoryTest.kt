package com.satriabajaringan.sipasti.data

import com.satriabajaringan.sipasti.data.repository.DraftRepository
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class DraftRepositoryTest {
    @Test
    fun `ketikan berisi diambil sekali lalu kosong`() {
        val repo = DraftRepository()
        repo.handOff("worth it gak?")

        assertEquals("worth it gak?", repo.take())
        assertNull(repo.take())
    }

    @Test
    fun `ketikan berisi menggantikan teks yang sudah ada di aplikasi`() {
        val repo = DraftRepository()
        repo.handOff("mending yang mana?")

        assertEquals("mending yang mana?", repo.applyTo("ketikan lama"))
        // Pemanggilan kedua tidak menimpa teks yang sekarang ada di aplikasi.
        assertEquals("ketikan baru", repo.applyTo("ketikan baru"))
    }

    @Test
    fun `ketikan kosong atau spasi saja mempertahankan teks yang sudah ada di aplikasi`() {
        val repo = DraftRepository()
        repo.handOff("")
        assertNull(repo.take())
        assertEquals("ketikan lama", repo.applyTo("ketikan lama"))

        repo.handOff("   \n\t  ")
        assertNull(repo.take())
        assertEquals("ketikan lama", repo.applyTo("ketikan lama"))
    }

    @Test
    fun `titipan kosong membersihkan titipan lama yang belum sempat diambil`() {
        val repo = DraftRepository()
        repo.handOff("teks lama dari panel")
        repo.handOff("   ")

        assertNull(repo.take())
        assertEquals("isi aplikasi", repo.applyTo("isi aplikasi"))
    }
}
