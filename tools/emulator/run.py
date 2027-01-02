"""Menjalankan aplikasi di emulator dengan server tiruan, dan mengambil screenshot tiap layar.

Dijalankan oleh .github/workflows/emulator.yml. APK-nya harus dibangun dengan local.properties:
    SIPASTI_API_KEY=kunci-tiruan
    SIPASTI_BASE_URL=http://10.0.2.2:8080
"""

import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

import fake_server

PACKAGE = "com.satriabajaringan.sipasti"
ROOT = pathlib.Path(__file__).parents[2]
SHOTS = ROOT / "screenshots"
SHARE_1 = (
    "🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya kehabisan! "
    "https://tk.tokopedia.com/ZStLt9VgT/"
)
SHARE_2 = "Cek barang ini https://www.tokopedia.com/liger-official-store/handsfree-jb-12"


def adb(*args, check=True):
    return subprocess.run(["adb", *args], check=check, capture_output=True, timeout=120).stdout


def shell(command, check=True):
    return adb("shell", command, check=check).decode(errors="replace")


def nodes():
    """Semua yang terlihat di layar: (teks, kelas, tengah)."""
    shell("rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml", check=False)
    xml = shell("cat /sdcard/ui.xml", check=False)
    if "<hierarchy" not in xml:
        return []
    found = []
    for node in ET.fromstring(xml[xml.index("<?xml"):]).iter("node"):
        x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
        text = node.get("text") or node.get("content-desc") or ""
        found.append((text, node.get("class"), ((x1 + x2) // 2, (y1 + y2) // 2)))
    # Emulator yang baru menyala kadang menampilkan dialog ini di atas aplikasi, kapan saja.
    if any("Launcher isn't responding" in label for label, _, _ in found):
        x, y = next(center for label, _, center in found if label == "Wait")
        shell(f"input tap {x} {y}")
        time.sleep(1)
        return nodes()
    return found


def wait(text, seconds=40, exact=False):
    """Menunggu teks tampil, lalu mengembalikan letaknya."""
    end = time.time() + seconds
    seen = []
    while time.time() < end:
        seen = nodes()
        for label, _, center in seen:
            if label == text if exact else text in label:
                return center
        time.sleep(0.5)
    shot("GAGAL")
    sys.exit(f"Tidak menemukan {text!r}. Yang ada: {[n[0] for n in seen if n[0]]}")


def scroll_to(text):
    """Menggulung obrolan ke bawah sampai teksnya terlihat."""
    for _ in range(8):
        if any(text in n[0] for n in nodes()):
            return
        shell("input swipe 540 1300 540 700 400")
        time.sleep(1)
    shot("GAGAL")
    sys.exit(f"Tidak menemukan {text!r} sesudah digulung")


def scroll_up_to(text):
    """Menggulung obrolan ke atas sampai teksnya terlihat."""
    for _ in range(8):
        if any(text in n[0] for n in nodes()):
            return
        shell("input swipe 540 700 540 1300 400")
        time.sleep(1)
    shot("GAGAL")
    sys.exit(f"Tidak menemukan {text!r} sesudah digulung ke atas")


def node_bounds(text, exact=False, last=False):
    """Mengembalikan (x1, y1, x2, y2) untuk node teks yang sedang tampil di layar."""
    wait(text, exact=exact)
    xml = shell("cat /sdcard/ui.xml", check=False)
    matches = []
    for node in ET.fromstring(xml[xml.index("<?xml"):]).iter("node"):
        label = node.get("text") or node.get("content-desc") or ""
        if label == text if exact else text in label:
            matches.append(tuple(map(int, re.findall(r"-?\d+", node.get("bounds")))))
    if matches:
        return matches[-1] if last else matches[0]
    shot("GAGAL")
    sys.exit(f"Tidak menemukan batas {text!r}")


def edit_text_bounds():
    """Mengembalikan (x1, y1, x2, y2) untuk kolom ketik yang tampil di layar."""
    wait("Kirim", exact=True)
    xml = shell("cat /sdcard/ui.xml", check=False)
    for node in ET.fromstring(xml[xml.index("<?xml"):]).iter("node"):
        if node.get("class") == "android.widget.EditText":
            return tuple(map(int, re.findall(r"-?\d+", node.get("bounds"))))
    shot("GAGAL")
    sys.exit("Tidak menemukan EditText")


def assert_in_visible_chat(labels, top_y, bottom_y):
    """Memastikan tiap teks tampil di layar dan seluruh kotak batasnya berada di antara header dan kolom ketik."""
    for text, exact in labels:
        x1, y1, x2, y2 = node_bounds(text, exact=exact, last=True)
        assert y1 >= top_y and y2 <= bottom_y, (
            f"{text!r} di [{x1},{y1},{x2},{y2}], di luar area chat [{top_y}, {bottom_y}]"
        )


def find_node_bounds(text, exact=False, last=False):
    """Seperti node_bounds, tetapi mengembalikan None bila tidak ada di layar saat ini."""
    nodes()
    xml = shell("cat /sdcard/ui.xml", check=False)
    if "<hierarchy" not in xml:
        return None
    matches = []
    for node in ET.fromstring(xml[xml.index("<?xml"):]).iter("node"):
        label = node.get("text") or node.get("content-desc") or ""
        if label == text if exact else text in label:
            matches.append(tuple(map(int, re.findall(r"-?\d+", node.get("bounds")))))
    if not matches:
        return None
    return matches[-1] if last else matches[0]


def first_chat_text(top_y, bottom_y):
    """Mengembalikan (teks, y1) teks pesan pertama yang terlihat penuh di area chat."""
    nodes()
    xml = shell("cat /sdcard/ui.xml", check=False)
    for node in ET.fromstring(xml[xml.index("<?xml"):]).iter("node"):
        if node.get("class") != "android.widget.TextView":
            continue
        text = node.get("text") or ""
        if len(text) < 20:
            continue
        _, y1, _, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
        if y1 >= top_y and y2 <= bottom_y:
            return text, y1
    shot("GAGAL")
    sys.exit("Tidak menemukan teks pesan di area chat")


def assert_proposal_buttons_clear(header_bottom, input_top):
    """Memastikan ketiga tombol pengajuan utuh di area chat, di atas gradasi bawah dan tidak tertutup panah."""
    arrow = find_node_bounds("Ke pesan terbaru", exact=True)
    # Teks tombol punya jarak ~36px ke tepi bawah pil tombol; gradasi bawah ~63px, lingkaran panah ~26px di atas ikon.
    safe_bottom = min(input_top - 72, arrow[1] - 60) if arrow else input_top - 72
    results = {label: find_node_bounds(label, exact=True, last=True) for label in ("Setujui", "Ubah", "Nggak usah")}
    print(
        f"proposal_buttons={results} chat=[{header_bottom}, {input_top}] arrow={arrow} safe_bottom={safe_bottom}",
        flush=True,
    )
    for label, bounds in results.items():
        assert bounds is not None, f"Tombol {label!r} tidak tampil di layar. results={results} arrow={arrow}"
        x1, y1, x2, y2 = bounds
        assert y1 >= header_bottom and y2 <= safe_bottom, (
            f"Tombol {label!r} di [{x1},{y1},{x2},{y2}], di luar batas aman [{header_bottom}, {safe_bottom}] "
            f"(chat=[{header_bottom}, {input_top}], arrow={arrow})"
        )


def gone(text):
    assert not any(text in n[0] for n in nodes()), f"{text!r} seharusnya tidak ada"


def tap(text, exact=True):
    x, y = wait(text, exact=exact)
    shell(f"input tap {x} {y}")
    time.sleep(1)


def read_edit_text():
    """Membaca (teks, tengah) dari EditText yang tampil di layar."""
    return next((t, c) for t, kind, c in nodes() if kind == "android.widget.EditText")


def write(text):
    """Mengetik ke kolom yang tampil, menunggu semua kata masuk dan stabil, lalu mengembalikan isi akhirnya."""
    placeholders = {"", "Nama chat", "Batas harga", "Apa yang kurang, atau yang kamu suka?"}
    numeric = text.isdigit()
    expected_words = len(text.split())
    last_seen = ""

    for attempt in range(3):
        _, (x, y) = read_edit_text()
        shell(f"input tap {x} {y}")
        time.sleep(0.5)
        shell(f"input text '{text.replace(' ', '%s')}'")
        end = time.time() + 10
        previous = None
        while time.time() < end:
            time.sleep(0.5)
            current, _ = read_edit_text()
            last_seen = current
            if numeric:
                ready = "".join(ch for ch in current if ch.isdigit()) == text
            else:
                ready = current not in placeholders and len(current.split()) >= expected_words
            if ready and current == previous:
                return current.strip()
            previous = current
        if attempt < 2:
            # Kosongkan kolom lalu ulangi kalau keyboard lambat melewatkan kata.
            for _ in range(5):
                cur, center = read_edit_text()
                if cur in placeholders or (numeric and not any(ch.isdigit() for ch in cur)):
                    break
                shell(f"input tap {center[0]} {center[1]}")
                shell("input keyevent KEYCODE_MOVE_END " + "KEYCODE_DEL " * min(len(cur) + 10, 60))
                time.sleep(0.5)

    shot("GAGAL")
    sys.exit(f"Gagal mengetik {text!r}; isi kolom terakhir: {last_seen!r}")


def clear_field():
    """Mengosongkan kolom ketik yang tampil. Keyboard kadang melewatkan sebagian tombol hapus, jadi diulang."""
    for _ in range(5):
        text, center = next((text, center) for text, kind, center in nodes() if kind == "android.widget.EditText")
        if text in ("", "Nama chat"):
            return
        shell(f"input tap {center[0]} {center[1]}")
        shell("input keyevent KEYCODE_MOVE_END " + "KEYCODE_DEL " * 30)
        time.sleep(1)
    shot("GAGAL")
    sys.exit(f"Kolomnya masih berisi {text!r}")


def shot(name):
    SHOTS.mkdir(exist_ok=True)
    (SHOTS / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p"))
    print("screenshot", name, flush=True)


def share(text, component=True):
    target = f"-n {PACKAGE}/.ShareActivity" if component else ""
    shell(f"am start -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '{text}' {target}")


def open_app():
    shell(f"am start -n {PACKAGE}/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER")


def shop():
    """Halaman aplikasi lain (Pengaturan > Layar milik Android) sebagai pengganti toko di belakang panel."""
    shell("am start -a android.settings.DISPLAY_SETTINGS")
    wait("rightness")


def in_front():
    """Aplikasi yang sedang aktif."""
    lines = [line for line in shell("dumpsys activity activities").splitlines() if "ResumedActivity" in line]
    return re.search(r"(\S+)/", " ".join(lines))[1]


def closed(name):
    """Panelnya sudah tertutup, dan halaman toko yang tadi kembali di depan."""
    end = time.time() + 15
    while in_front() == PACKAGE:
        if time.time() > end:
            shot("GAGAL")
            sys.exit(f"Panel tidak tertutup lewat {name}")
        time.sleep(0.5)
    assert in_front() == "com.android.settings", in_front()
    wait("rightness")
    print("tertutup lewat", name, flush=True)


def settled(handle):
    """Panelnya terbuka penuh. uiautomator bisa membaca layar sebelum gerakannya selesai, jadi ditunggu."""
    end = time.time() + 10
    while (now := wait("Tutup panel")) != handle:
        if time.time() > end:
            shot("GAGAL")
            sys.exit(f"Pegangan panel di {now}, seharusnya di {handle}")


def set_dark(is_dark):
    if SDK == 29:  # `cmd uimode` belum berpengaruh di Android 10, jadi lewat Pengaturan
        shop()
        tap("Dark theme")
        if any(n[0] == "Got it" for n in nodes()):
            tap("Got it")
    else:
        shell(f"cmd uimode night {'yes' if is_dark else 'no'}")
    time.sleep(3)


def keyboard_shown():
    return "mInputShown=true" in shell("dumpsys input_method")


def kill():
    """Seperti Android mematikan aplikasi di latar belakang."""
    shell("input keyevent KEYCODE_HOME")
    # `am kill` hanya mematikan aplikasi yang sudah dianggap di latar belakang, dan itu bisa makan beberapa detik.
    end = time.time() + 60
    while shell(f"pidof {PACKAGE}", check=False).strip():
        assert time.time() < end, "Prosesnya masih hidup"
        time.sleep(2)
        shell(f"am kill {PACKAGE}")


def wait_answer(count):
    """Menunggu jawaban ke-count selesai terkirim dan tampil."""
    end = time.time() + 90
    while fake_server.Handler.answered < count:
        assert time.time() < end, "Jawabannya tidak pernah selesai"
        time.sleep(0.5)
    time.sleep(2)
    gone("TEKS YANG DITARIK")


def chats():
    return [body for path, body in fake_server.Handler.requests if path.endswith("/chat/stream")]


def onboarding_to_button(name, button="Mulai"):
    """Menggulung penjelasan Share sampai mentok bawah. Geserannya muat di layar tegak maupun diputar."""
    for _ in range(4):
        shell("input swipe 540 900 540 300 400")
    time.sleep(1)
    wait(button, exact=True)
    shot(name)


def onboarding_from_settings():
    """Cara pakai Share dari Pengaturan: dengan animasi, lalu dengan font HP 200%."""
    shell("settings put global animator_duration_scale 1")
    tap("Cara pakai Share")
    time.sleep(4)  # animasinya selesai sesudah sekitar 3,2 detik
    wait("bisa sampai tiga barang")
    shot("24-penjelasan-dari-pengaturan")
    gone("Mulai")
    shell("settings put global animator_duration_scale 0")
    tap("Selesai")
    wait("Versi")
    # Diputar tetap "Selesai", dan tombol kembali menuju layar yang sama.
    tap("Cara pakai Share")
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    onboarding_to_button("24b-penjelasan-dari-pengaturan-diputar", "Selesai")
    shell("settings put system user_rotation 0")
    time.sleep(3)
    shell("input keyevent KEYCODE_BACK")
    wait("Versi")
    shell("settings put system font_scale 2.0")
    time.sleep(3)
    tap("Cara pakai Share")
    wait("Cek dulu cocoknya")
    shot("25-penjelasan-font-200")
    onboarding_to_button("26-penjelasan-font-200-tombol", "Selesai")
    tap("Selesai")
    shell("settings put system font_scale 1.0")
    time.sleep(3)
    wait("Versi")


def in_other_modes(name, last):
    """Layar yang sedang terbuka, waktu HP diputar dan dengan font 200%: atasnya, lalu digulung sampai `last` terlihat."""
    for mode, on, off in (
        ("diputar", "accelerometer_rotation 0; settings put system user_rotation 1", "user_rotation 0"),
        ("font-200", "font_scale 2.0", "font_scale 1.0"),
    ):
        shell(f"settings put system {on}")
        time.sleep(4)
        shot(f"{name}-{mode}")
        for _ in range(4):
            shell("input swipe 540 650 540 300 400")
        for _ in range(6):
            if any(last in n[0] for n in nodes()):
                break
            shell("input swipe 540 650 540 300 400")
            time.sleep(0.5)
        time.sleep(1)
        wait(last)
        shot(f"{name}-{mode}-bawah")
        shell(f"settings put system {off}")
        time.sleep(3)


def flow():
    open_app()
    wait("Cek dulu cocoknya")
    shot("01-penjelasan-share")
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    wait("Cek dulu cocoknya")
    shot("22-penjelasan-diputar")
    onboarding_to_button("23-penjelasan-diputar-tombol")
    shell("settings put system user_rotation 0")
    time.sleep(3)
    tap("Mulai")
    wait("Belum ada riwayat")
    shot("02-beranda-kosong")
    in_other_modes("70-beranda-kosong", "Belum ada riwayat cek")
    tap("Pengaturan")
    wait("Versi")
    shot("03-pengaturan")
    in_other_modes("71-pengaturan", "Versi")
    onboarding_from_settings()
    tap("Kembali")
    tap("Chat dengan SiPasti")
    wait("Share barang dari")
    shot("04-chat-kosong")

    # Barang pertama lewat daftar Share milik Android, bukan langsung ke SiPasti.
    shop()
    share(SHARE_1, component=False)
    wait("SiPasti")
    shot("05-daftar-share")
    for _ in range(5):
        labels = [n[0] for n in nodes()]
        once = next((label for label in labels if label.lower() == "just once"), None)
        if "Tutup panel" in labels:
            break
        # Ketukan di emulator yang lambat kadang tidak terbaca, jadi diulang.
        tap("SiPasti")
        if once and in_front() != PACKAGE:
            tap(once)
        time.sleep(3)
    wait("Moondrop")
    shot("06-share-satu-kartu")
    assert not chats(), "Belum boleh bertanya sebelum user bertanya"

    # Kartu bertahan sesudah prosesnya mati.
    kill()
    share(SHARE_2)
    wait("Handsfree")
    wait("Moondrop")
    wait("Mending yang mana?")
    shot("07-dua-kartu-sesudah-proses-mati")
    tap("Tutup")

    # Bertanya soal barang pertama saja.
    open_app()
    share(SHARE_2)
    x, y = [c for t, _, c in nodes_when("Handsfree") if t == "Hapus"][1]
    shell(f"input tap {x} {y}")
    time.sleep(1)
    gone("Handsfree")
    write("bisa dicolok ke hp tanpa jack?")
    shot("08-mengetik")
    tap("Kirim")
    # Tanpa wait(): uiautomator menunggu layar diam, padahal jawabannya sedang mengalir.
    shot("09-sedang-bekerja")
    time.sleep(4)
    shot("10-jawaban-mengalir")
    wait_answer(1)
    shot("11-jawaban")
    scroll_to("bisa salah")
    shot("11-kartu-di-jawaban")
    assert len(chats()[-1]["links"]) == 1
    tap("Tutup")

    # Barang kedua di chat yang sama, sesudah prosesnya mati lagi.
    kill()
    share(SHARE_2)
    wait("Handsfree")
    shot("12-barang-kedua")
    tap("Mending yang mana?")
    wait_answer(2)
    shot("13-perbandingan")
    assert chats()[-1]["session_id"] == "ses_contoh" and len(chats()[-1]["links"]) == 1
    scroll_to("bisa salah")
    shot("14-kartu-perbandingan")

    # Diputar.
    before = len(fake_server.Handler.requests)
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    shot("15-diputar")
    wait("Moondrop")
    shell("settings put system user_rotation 0")
    time.sleep(3)
    assert len(fake_server.Handler.requests) == before, "Memutar layar tidak boleh mengirim ulang"
    tap("Tutup")

    # Riwayat.
    # Aplikasinya terakhir ditinggal di layar chat, dan Android mengembalikannya ke sana.
    open_app()
    tap("Kembali")
    wait("Lanjutkan chat")
    shot("16-riwayat")
    tap("Lanjutkan chat")
    tap("Chat baru")
    wait("Share barang dari")
    tap("Kembali")
    tap("Moondrop", exact=False)
    wait("Chat baru")
    shot("17-dibuka-dari-riwayat")


def nodes_when(text):
    wait(text)
    return nodes()


def error_flow(server):
    server.shutdown()
    server.server_close()
    write("yakin?")
    tap("Kirim")
    wait("Koneksi terputus")
    shot("18-tanpa-koneksi")
    fake_server.start()
    tap("Coba lagi")
    wait_answer(3)
    gone("Koneksi terputus")
    shot("19-sesudah-coba-lagi")
    share("teks tanpa link")
    wait("Tidak ada link barang")
    shot("20-tanpa-link")


def share_panel():
    """Panel di atas aplikasi lain: tiap cara menutup, gulungan, keyboard, putar, dan tema."""
    wait("Tutup panel")
    tap("Oke")
    tap("Chat baru")
    tap("Tutup")
    shop()
    shot("30-toko")

    # Naik dan turun, diperlambat supaya setengah jalannya terlihat.
    shell("settings put global animator_duration_scale 10")
    share(SHARE_2)
    for part in "abcde":
        shot(f"31-naik-{part}")
    time.sleep(4)
    handle = wait("Tutup panel")
    shot("32-panel-terbuka")
    tap("Tutup")
    shot("33-turun")
    closed("tombol Tutup")
    shell("settings put global animator_duration_scale 1")

    def reopen():
        share(SHARE_2)
        settled(handle)

    reopen()
    shell("input keyevent KEYCODE_BACK")
    closed("tombol kembali")
    reopen()
    shell("input tap 540 230")
    closed("bagian yang gelap")
    reopen()
    tap("Tutup panel")
    closed("ketukan di pegangan, yang dipakai TalkBack")
    reopen()
    shell(f"input swipe 540 {handle[1]} 540 {handle[1] + 200} 600")
    time.sleep(1)
    settled(handle)  # geseran pendek kembali terbuka
    shell(f"input swipe 540 {handle[1]} 540 2000 600")
    closed("geser pegangan")
    if shell("settings get secure navigation_mode").strip() == "2":
        reopen()
        shell("input swipe 2 1200 600 1200 150")
        closed("gestur kembali")

    # Keyboard. Tombol kembali menutup keyboard dulu, baru panelnya.
    reopen()
    sent_long = write("jawaban panjang ya")
    assert keyboard_shown()
    settled(handle)  # panel tidak ikut naik
    shot("34-keyboard-satu-kartu")
    shell("input keyevent KEYCODE_BACK")
    time.sleep(1)
    assert not keyboard_shown()
    settled(handle)
    before = fake_server.Handler.answered
    tap("Kirim")
    wait_answer(before + 1)
    shot("35-jawaban-panjang")

    # Menggulung cepat dari tengah sampai paling atas tidak menutup panel.
    shell("input swipe 540 1300 540 900 500")
    time.sleep(1)
    shot("36-digulung")
    shell("input swipe 540 700 540 1800 70")
    time.sleep(2)
    settled(handle)
    wait(sent_long)
    shot("37-kembali-ke-atas")
    shell("input swipe 540 700 540 1800 600")
    closed("geser obrolan yang sudah di paling atas")

    # Ditutup saat menjawab, lalu dibuka lagi oleh Share berikutnya.
    reopen()
    sent_mending = write("mending mana")
    before = fake_server.Handler.answered
    tap("Kirim")
    tap("Tutup")
    closed("tombol Tutup saat menjawab")
    wait_answer(before + 1)  # sekitar 20 detik; tanpa AnswerService, Android 15 memutusnya lebih cepat
    assert in_front() == "com.android.settings"
    share(SHARE_1)
    wait("Hapus")
    wait(sent_mending)
    wait("Colokannya tidak disebut")
    shot("38-jawaban-selesai-saat-tertutup")

    # Share berikutnya saat panel masih terbuka: panel yang sama, dua kartu.
    share(SHARE_2)
    time.sleep(3)
    assert len([n for n in nodes() if n[0] == "Hapus"]) == 2
    wait("Mending yang mana?")  # tetap terlihat walaupun jawaban sebelumnya panjang
    shot("39-dua-kartu")
    sent_beda = write("bedanya apa")
    shot("40-keyboard-dua-kartu")
    wait("Kirim", exact=True)
    shell("input keyevent KEYCODE_BACK")

    # Diputar, dengan dan tanpa keyboard.
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    shot("41-diputar")
    wait("Tutup panel")
    wait(sent_beda)
    x, y = next(center for _, kind, center in nodes() if kind == "android.widget.EditText")
    shell(f"input tap {x} {y}")
    time.sleep(2)
    shot("42-diputar-keyboard")
    wait("Kirim", exact=True)
    shell("input keyevent KEYCODE_BACK")
    shell("settings put system user_rotation 0")
    settled(handle)

    # Tema gelap, lalu proses mati saat panelnya terbuka.
    tap("Tutup")
    closed("tombol Tutup sesudah diputar")
    set_dark(True)
    reopen()
    shot("43-tema-gelap")
    tap("Tutup")
    closed("tombol Tutup di tema gelap")
    set_dark(False)
    reopen()
    kill()
    shop()
    share(SHARE_1)
    wait(sent_mending)
    assert len([n for n in nodes_when("Hapus") if n[0] == "Hapus"]) == 2
    shot("44-sesudah-proses-mati")
    shell("input keyevent KEYCODE_BACK")
    closed("tombol kembali sesudah proses mati")
    shell("settings put global animator_duration_scale 0")


def ask(text):
    before = fake_server.Handler.answered
    write(text)
    tap("Kirim")
    wait_answer(before + 1)


def feedback():
    return [body for path, body in fake_server.Handler.requests if path.endswith("/feedback")]


def is_checked(label):
    """Jempolnya terpilih. Tandanya ada di tombolnya, dan namanya di ikon di dalam tombol itu."""
    x, y = wait(label)
    for checked, *bounds in re.findall(
        r'checked="(\w+)"[^>]*?bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"',
        shell("cat /sdcard/ui.xml"),
    ):
        x1, y1, x2, y2 = map(int, bounds)
        if checked == "true" and x1 <= x <= x2 and y1 <= y <= y2:
            return True
    return False


def history():
    """Isi Riwayat dari atas ke bawah."""
    wait("Riwayat cek", exact=True)
    return [text for text, _, _ in nodes()]


def chat_actions():
    """Menu chat, jempol, dan masukan, di HP bertema terang."""
    shell(f"pm clear {PACKAGE}")
    open_app()
    tap("Mulai")
    wait("Belum ada riwayat")
    shot("50-mode-terang-beranda")
    tap("Chat dengan SiPasti")
    wait("Share barang dari")
    shot("51-mode-terang-chat")
    tap("Menu chat")
    wait("Cara pakai")
    for label in ("Bagikan", "Sematkan", "Ganti nama", "Hapus chat"):
        gone(label)
    shot("52-menu-chat-kosong")
    tap("Cara pakai")
    wait("Cara pakai SiPasti")
    shot("53-cara-pakai")
    tap("Selesai")
    wait("Share barang dari")

    # Sematkan dan ganti nama, lalu chat lain yang lebih baru. Kata Inggris, supaya tidak diubah autocorrect keyboard.
    ask("rice cooker kecil")
    tap("Menu chat")
    wait("Hapus chat")
    shot("54-menu")
    tap("Sematkan")
    tap("Menu chat")
    wait("Lepas sematan")
    tap("Ganti nama")
    wait("rice cooker kecil")
    shot("55-ganti-nama")
    clear_field()
    write("Gift ideas")
    shot("56-ganti-nama-keyboard")
    tap("Simpan")
    wait("Gift ideas", exact=True)
    ask("any other")
    wait("Gift ideas", exact=True)
    shot("57-nama-baru")
    tap("Chat baru")
    ask("compare noise cancelling headphones for long flights with a good microphone and small ears")
    tap("Chat baru")
    ask("desk lamp")
    tap("Kembali")
    for name in ("58-riwayat-disematkan", "59-riwayat-sesudah-proses-mati"):
        rows = history()
        assert rows.index("Gift ideas") < rows.index("desk lamp"), rows
        wait("Disematkan", exact=True)
        shot(name)
        kill()
        open_app()
    in_other_modes("72-beranda-riwayat", "headphones")
    tap("Lanjutkan chat")
    wait("desk lamp")
    tap("Kembali")

    # Jempol.
    tap("desk lamp")
    scroll_to("Jawaban membantu")
    tap("Jawaban membantu")
    time.sleep(2)
    assert is_checked("Jawaban membantu")
    shot("60-jempol")
    kill()
    open_app()
    scroll_to("Jawaban membantu")
    assert is_checked("Jawaban membantu"), "Jempolnya hilang sesudah proses mati"
    fake_server.Handler.feedback_status = 503
    tap("Jawaban kurang membantu")
    wait("Penilaianmu belum terkirim")
    shot("61-jempol-gagal")
    tap("Oke")
    scroll_to("Jawaban membantu")
    assert is_checked("Jawaban membantu") and not is_checked("Jawaban kurang membantu")
    fake_server.Handler.feedback_status = 204
    tap("Jawaban membantu")
    time.sleep(2)
    assert not is_checked("Jawaban membantu")
    assert [f["rating"] for f in feedback()] == ["up", "down", "none"], feedback()
    assert len({f["id"] for f in feedback()}) == 1 and feedback()[0]["question"] == "desk lamp"

    # Bagikan: teksnya bersih.
    tap("Bagikan jawaban")
    time.sleep(3)
    gone("**")
    shot("62-bagikan")
    shell("input keyevent KEYCODE_BACK")

    # Masukan: ketikannya tetap ada kalau gagal.
    tap("Menu chat")
    tap("Kirim masukan")
    wait("Apa yang kurang")
    shot("63-masukan")
    write("nice cards")
    shot("64-masukan-keyboard")
    fake_server.Handler.feedback_status = 503
    tap("Kirim")
    wait("Belum terkirim")
    wait("nice cards")
    shot("65-masukan-gagal")
    fake_server.Handler.feedback_status = 204
    tap("Kirim")
    wait("Masukan terkirim")
    shot("66-masukan-terkirim")
    tap("Oke")
    failed, sent = feedback()[-2:]
    assert failed == sent and sent["kind"] == "general" and sent["comment"] == "nice cards", sent
    assert "rating" not in sent

    # Hapus: dibatalkan dulu, lalu saat menjawab. Letaknya dicatat, karena uiautomator menunggu layar diam.
    menu = wait("Menu chat")
    tap("Menu chat")
    item = wait("Hapus chat", exact=True)
    tap("Hapus chat")
    wait("Hapus chat ini?")
    confirm = wait("Hapus chat", exact=True)
    shot("67-hapus")
    tap("Batal")
    wait("desk lamp")
    answered = fake_server.Handler.answered
    write("yakin")
    shell("input keyevent KEYCODE_BACK")
    tap("Kirim")
    for x, y in (menu, item, confirm):
        shell(f"input tap {x} {y}")
        time.sleep(1)
    wait("Share barang dari")
    shot("68-sesudah-dihapus")
    time.sleep(25)
    assert fake_server.Handler.answered == answered, "Jawabannya tidak dihentikan"
    wait("Share barang dari")
    tap("Kembali")
    rows = history()
    assert "Gift ideas" in rows and "desk lamp" not in rows, rows
    shot("69-riwayat-sesudah-dihapus")


def choice_above_cards(product):
    """Baris "Lanjut di" ada tepat di atas kartu barang, dan "Chat baru" di sebelahnya utuh. Mengembalikan tengah tombolnya."""
    label = node_bounds("Lanjut di “")
    button = node_bounds("Chat baru", exact=True, last=True)
    card = node_bounds(product, last=True)
    width = int(re.findall(r"(\d+)x\d+", shell("wm size"))[-1])
    assert label[2] <= button[0] and button[2] <= width, f"Tombolnya terpotong: {label} {button}"
    assert max(label[3], button[3]) <= card[1], f"Bukan di atas kartu: {label} {button} {card}"
    return (button[0] + button[2]) // 2, (button[1] + button[3]) // 2


def new_chat():
    """Chat baru dari Beranda dan panel Share: barang ikut, chat lama utuh, dan jawaban lama tidak ikut (T-026)."""
    first = "bisa dicolok ke hp"
    shell(f"pm clear {PACKAGE}")
    open_app()
    tap("Mulai")
    wait("Belum ada riwayat")
    gone("Chat baru")

    # Belum ada chat: panel tidak memberi pilihan, dan Beranda hanya punya satu tombol.
    shop()
    share(SHARE_1)
    wait("Moondrop")
    gone("Lanjut di “")
    tap("Tutup")
    open_app()
    wait("Lanjut tanya 1 barang")
    gone("Chat baru")
    shot("110-beranda-barang-tanpa-chat")

    # Melanjutkan: Share berikutnya langsung dikirim ke chat yang sama, seperti sebelum ada pilihannya.
    shop()
    share(SHARE_1)
    wait("Moondrop")
    ask(first)
    gone("Lanjut di “")
    share(SHARE_2)
    wait("Handsfree")
    wait("Lanjut di “Moondrop")
    choice_above_cards("Handsfree")
    shot("111-panel-judul-panjang")
    tap("Mending yang mana?")
    wait_answer(fake_server.Handler.answered + 1)
    gone("Lanjut di “")
    assert chats()[-1]["session_id"] == "ses_contoh" and len(chats()[-1]["links"]) == 1, chats()[-1]

    # Judul yang diganti user, layar sempit, font besar, dan keyboard.
    tap("Menu chat")
    tap("Ganti nama")
    wait("Nama chat")
    clear_field()
    write("Gift ideas")
    tap("Simpan")
    wait("Gift ideas", exact=True)
    share(SHARE_2)
    wait("Handsfree")
    wait("Lanjut di “Gift ideas”")
    shell("wm density 540")  # 320 dp
    time.sleep(3)
    wait("Handsfree")
    choice_above_cards("Handsfree")
    shot("112-panel-320dp")
    shell("settings put system font_scale 2.0")
    time.sleep(3)
    shot("113-panel-320dp-font-200")
    choice_above_cards("Handsfree")
    shell("settings put system font_scale 1.0; wm density 480")  # 360 dp
    time.sleep(3)
    typed = write("worth it")
    assert keyboard_shown()
    shot("114-panel-360dp-keyboard")
    assert node_bounds("Kirim", exact=True)[1] > node_bounds("Tutup", exact=True)[3]
    wait("Handsfree")
    shell("wm density reset")
    time.sleep(3)

    # Chat baru dengan keyboard terbuka: ketikan dan kartunya tetap ada, dan tidak ada yang terkirim.
    if not keyboard_shown():
        _, (x, y) = read_edit_text()
        shell(f"input tap {x} {y}")
        time.sleep(1)
    assert keyboard_shown()
    x, y = choice_above_cards("Handsfree")
    shot("115-panel-keyboard")
    before = len(fake_server.Handler.requests)
    shell(f"input tap {x} {y}")
    time.sleep(1)
    gone("Lanjut di “")
    wait("Handsfree")
    assert read_edit_text()[0].strip() == typed, read_edit_text()
    assert len([n for n in nodes() if n[0] == "Hapus"]) == 1
    assert len(fake_server.Handler.requests) == before, "Chat baru tidak boleh mengirim apa pun"
    shot("116-panel-chat-baru")
    shell("input keyevent KEYCODE_BACK")
    time.sleep(1)
    tap("Kirim")
    wait_answer(fake_server.Handler.answered + 1)
    assert not chats()[-1].get("session_id") and len(chats()[-1]["links"]) == 1, chats()[-1]
    assert "handsfree" in chats()[-1]["links"][0]["url"].lower(), chats()[-1]

    # Kartu dihapus: pilihannya ikut hilang.
    share(SHARE_1)
    wait("Lanjut di “")
    tap("Hapus")
    gone("Lanjut di “")

    # Chat baru saat masih menjawab: jawaban lama berhenti, dan pertanyaannya bisa dicoba lagi dari Riwayat.
    tap("Chat baru")
    wait("Share barang dari")
    write("jawaban panjang")
    shell("input keyevent KEYCODE_BACK")
    answered = fake_server.Handler.answered
    tap("Kirim")
    share(SHARE_1)
    wait("Lanjut di “jawaban panjang”")
    x1, y1, x2, y2 = node_bounds("Chat baru", exact=True, last=True)
    x, y = (x1 + x2) // 2, (y1 + y2) // 2
    assert fake_server.Handler.answered == answered, "Jawabannya keburu selesai"
    shell(f"input tap {x} {y}")
    time.sleep(1)
    wait("Share barang dari")
    wait("Moondrop")
    time.sleep(25)
    assert fake_server.Handler.answered == answered, "Jawaban lama tidak dihentikan"
    wait("Share barang dari")
    gone("Coba lagi")
    shot("117-panel-chat-baru-saat-menjawab")
    tap("Tutup")
    open_app()
    wait("Lanjut tanya 1 barang")
    gone("Chat baru")
    tap("jawaban panjang", exact=False)
    wait("Coba lagi")
    shot("118-chat-lama-coba-lagi")
    tap("Coba lagi")
    wait_answer(answered + 1)
    gone("Coba lagi")
    gone("Lanjut di “")  # hanya di panel Share

    # Beranda dengan chat dan barang: dua-duanya kelihatan. Chat baru membawa barangnya.
    tap("Menu chat")
    tap("Sematkan")
    tap("Kembali")
    wait("Lanjut tanya 1 barang")
    wait("Chat baru", exact=True)
    rows = len([n for n in nodes() if "Gift ideas" in n[0] or "jawaban panjang" in n[0]])
    shot("119-beranda-chat-dan-barang")
    in_other_modes("120-beranda-chat-dan-barang", "Chat baru")
    before = len(chats())
    tap("Chat baru")
    wait("Share barang dari")
    wait("Moondrop")
    shot("121-chat-baru-dari-beranda")
    assert len(chats()) == before
    tap("Kembali")
    wait("Lanjut tanya 1 barang")
    gone("Chat baru")
    assert len([n for n in nodes() if "Gift ideas" in n[0] or "jawaban panjang" in n[0]]) == rows

    # Chat lama yang disematkan, lalu cara pakai dari menunya: chat dan kartunya tetap ada.
    tap("jawaban panjang", exact=False)
    wait("Menu chat")
    tap("Menu chat")
    wait("Lepas sematan")
    tap("Cara pakai")
    wait("Selesai", exact=True)
    shell("settings put system accelerometer_rotation 0; settings put system user_rotation 1")
    time.sleep(4)
    wait("Selesai", exact=True)
    shot("122-cara-pakai-diputar")
    shell("settings put system user_rotation 0")
    time.sleep(3)
    tap("Selesai")
    gone("Cara pakai SiPasti")
    wait("Moondrop")
    wait("Menu chat")
    tap("Hapus")
    tap("Kembali")
    wait("Lanjutkan chat")
    wait("Chat baru", exact=True)
    shot("123-beranda-chat-aktif")


def clear_watch_price():
    """Mengosongkan kolom batas harga di dialog Ubah sampai tidak ada angka lagi."""
    for _ in range(6):
        text, center = next((t, c) for t, kind, c in nodes() if kind == "android.widget.EditText")
        if not any(ch.isdigit() for ch in text):
            return
        shell(f"input tap {center[0]} {center[1]}")
        shell("input keyevent KEYCODE_MOVE_END " + "KEYCODE_DEL " * 15)
        time.sleep(1)
    shot("GAGAL")
    sys.exit(f"Kolom batas harga masih berisi {text!r}")


def price_watch():
    """Alur pantau harga: pengajuan, ubah, setujui, Beranda, cek sekarang, notifikasi, berhenti, dan panel Share."""
    fake_server.Handler.reset_watches()
    shell(f"pm clear {PACKAGE}")
    open_app()
    tap("Mulai")
    wait("Belum ada riwayat")
    gone("Pantauan harga")
    tap("Chat dengan SiPasti")
    wait("Share barang dari")

    # Pengajuan muncul langsung di bawah jawaban, sebelum kartu barang lain; barang yang diajukan tidak diulang.
    ask("kabarin kalau di bawah 350 ribu")
    wait("Harga sekarang Rp373.000")
    wait("Kabari kalau Rp350.000 atau kurang")
    wait("Dicek tiap 6 jam selama 14 hari")
    wait("Setujui", exact=True)
    wait("Ubah", exact=True)
    wait("Nggak usah", exact=True)
    gone("Ke pesan terbaru")
    shot("80-pantau-kartu-pengajuan")
    scroll_to("Buka di Tokopedia")
    seen = nodes()
    m331_ys = [c[1] for t, _, c in seen if "Logitech M331" in t]
    assert m331_ys, [t for t, _, _ in seen if t]
    setujui_ys = [c[1] for t, _, c in seen if t == "Setujui"]
    if setujui_ys:
        assert setujui_ys[0] < m331_ys[0], "Kartu pengajuan harus di atas kartu barang lain"
    gone("Logitech Official Store")
    scroll_up_to("Harga sekarang Rp373.000")
    in_other_modes("81-pantau-kartu", "bisa salah")

    # Ubah batas harga dan lama pantauan sebelum disetujui.
    scroll_up_to("Ubah")
    tap("Ubah")
    wait("Ubah pantauan harga")
    clear_watch_price()
    # Batas kosong tidak bisa disetujui.
    tap("Setujui")
    wait("Isi batas harga lebih dari 0")
    write("340000")
    wait("Kabari kalau Rp340.000 atau kurang")
    if keyboard_shown():
        shell("input keyevent KEYCODE_BACK")
        time.sleep(1)
    tap("30 hari")
    shot("82-pantau-dialog-ubah")
    tap("Setujui")

    # Izin notifikasi baru diminta setelah persetujuan pertama di Android 13+.
    if SDK >= 33:
        wait("Allow", seconds=20, exact=True)
        shot("83-pantau-izin-notifikasi")
        tap("Allow")
    wait("Dipantau")
    wait("Cek pertama Rp373.000")
    wait("Rp340.000")
    wait("Dicek barusan")
    shot("84-pantau-disetujui")

    # Beranda: Pantauan harga di atas Riwayat cek, lalu diputar & font 200%, lalu Cek sekarang.
    tap("Kembali")
    wait("Pantauan harga", exact=True)
    wait("Logitech Pebble 2")
    wait("Harga terakhir Rp373.000")
    wait("Batas Rp340.000")
    wait("Dicek barusan")
    wait("Cek sekarang", exact=True)
    wait("Berhenti", exact=True)
    rows = [text for text, _, _ in nodes()]
    if "Riwayat cek" in rows:
        assert rows.index("Pantauan harga") < rows.index("Riwayat cek"), rows
    shot("85-pantau-beranda")
    in_other_modes("86-pantau-beranda", "Berhenti")

    fake_server.Handler.set_next_check_price(365000)
    tap("Cek sekarang")
    wait("Harga terakhir Rp365.000")
    wait("Dicek barusan")
    shot("87-pantau-cek-sekarang")

    # Aplikasi ditutup, harga mencapai target di server, JobScheduler memunculkan notifikasi.
    kill()
    fake_server.Handler.make_watch_reached(price=335000)
    job_out = shell(f"cmd jobscheduler run -f -u 0 {PACKAGE} 2001", check=False)
    print("jobscheduler:", job_out.strip(), flush=True)
    end = time.time() + 30
    notif_dump = ""
    while time.time() < end:
        notif_dump = shell("dumpsys notification --noredact", check=False)
        if PACKAGE in notif_dump and "pantauan_harga" in notif_dump:
            break
        time.sleep(1)
    assert PACKAGE in notif_dump and "pantauan_harga" in notif_dump, notif_dump[-2000:]
    assert "Harga tercapai" in notif_dump, notif_dump[-2000:]

    shell("cmd statusbar expand-notifications")
    time.sleep(2)
    wait("Harga tercapai")
    shot("88-pantau-notifikasi")
    tap("Harga tercapai")
    wait("Pantauan harga", exact=True)
    wait("Harga tercapai")
    wait("Harga terakhir Rp335.000")
    wait("Hapus", exact=True)
    shot("89-pantau-tercapai-beranda")

    # Kembali ke chat sesudah harga tercapai: kartu di chat ikut berubah jadi Harga tercapai (bukan Cek pertama).
    tap("Lanjutkan chat")
    scroll_to("Harga tercapai")
    wait("Harga terakhir Rp335.000")
    wait("Dicek barusan")
    gone("Cek pertama")
    shot("90-pantau-chat-tercapai")
    tap("Kembali")
    wait("Pantauan harga", exact=True)

    # Hapus pantauan yang sudah selesai meminta konfirmasi "Hapus dari daftar?".
    tap("Hapus")
    wait("Hapus dari daftar?")
    shot("91-pantau-dialog-hapus")
    tap("Hapus")
    time.sleep(2)
    gone("Pantauan harga")
    shot("92-pantau-sesudah-hapus")

    # Cek promo di panel Share dijalankan di chat sendiri: adb shell input text keluar dari touch mode dan memfokuskan tombol Setujui pengajuan lama di atas layar saat dialog Ubah dibuka.
    shop()
    share(SHARE_1)
    wait("Tutup panel")
    wait("Moondrop")
    tap("Chat baru")
    wait("Share barang dari")

    # Jawaban panjang dua paragraf + 1 sumber di kerapatan HP asli (480 = 360x800 dp), font biasa.
    shell("wm density 480")
    time.sleep(3)
    ask("masih kemahalan, promo kabarin di bawah 320 ribu")
    time.sleep(1)
    shot("93c-pantau-promo-panel")
    panel_header_bottom = node_bounds("Tutup", exact=True)[3]
    panel_input_top = edit_text_bounds()[1]
    assert_proposal_buttons_clear(panel_header_bottom, panel_input_top)
    shell("wm density reset")
    time.sleep(3)

    # Ulangi di panel Share dengan ukuran font 200%.
    shell("settings put system font_scale 2.0")
    time.sleep(3)
    ask("promo lagi ya")
    time.sleep(1)
    shot("93d-pantau-promo-panel-font-200")
    panel_header_200 = node_bounds("Tutup", exact=True)[3]
    panel_input_200 = edit_text_bounds()[1]
    assert_proposal_buttons_clear(panel_header_200, panel_input_200)
    shell("settings put system font_scale 1.0")
    time.sleep(3)

    # Kartu yang sama di panel Share sesudah percakapan panjang: dialog Ubah + Batal, lalu Setujui di kartu.
    tap("Chat baru")
    wait("Share barang dari")
    share(SHARE_1)
    wait("Moondrop")
    ask("jawaban superpanjang")
    wait("Ke pesan terbaru")
    ask("kabarin kalau turun")
    for _ in range(4):
        if any(t == "Nggak usah" for t, _, _ in nodes()):
            break
        shell("input swipe 540 1300 540 1000 400")
        time.sleep(1)
    panel_header_bottom = node_bounds("Tutup", exact=True)[3]
    panel_input_top = edit_text_bounds()[1]
    assert_in_visible_chat(
        [
            ("Logitech Pebble 2", False),
            ("Harga sekarang Rp373.000", False),
            ("Setujui", True),
            ("Ubah", True),
            ("Nggak usah", True),
        ],
        panel_header_bottom,
        panel_input_top,
    )
    gone("Ke pesan terbaru")
    shot("93-pantau-panel-share")
    panel_before_y = node_bounds("Harga sekarang Rp373.000", last=True)[1]
    tap("Ubah")
    wait("Ubah pantauan harga")
    clear_watch_price()
    write("340000")
    assert keyboard_shown(), "Keyboard seharusnya terbuka di dialog Ubah pada panel Share"
    shell("input keyevent KEYCODE_BACK")
    time.sleep(1)
    assert not keyboard_shown()
    tap("Batal")
    time.sleep(1)
    panel_after_batal_y = node_bounds("Harga sekarang Rp373.000", last=True)[1]
    assert abs(panel_after_batal_y - panel_before_y) <= 20, (
        f"Kartu di panel Share bergeser sesudah Batal: {panel_before_y} -> {panel_after_batal_y}"
    )
    assert_in_visible_chat(
        [("Setujui", True), ("Ubah", True), ("Nggak usah", True)],
        panel_header_bottom,
        panel_input_top,
    )
    gone("Ke pesan terbaru")
    tap("Setujui")
    wait("Dipantau")
    time.sleep(1)
    shot("93b-pantau-panel-share-disetujui")
    assert_in_visible_chat(
        [
            ("Logitech Pebble 2", False),
            ("Dipantau", True),
            ("Cek pertama Rp373.000", False),
            ("Dicek barusan", False),
        ],
        panel_header_bottom,
        panel_input_top,
    )
    gone("Ke pesan terbaru")
    tap("Tutup")
    closed("tombol Tutup sesudah pengajuan di panel Share")

    # Hentikan pantauan aktif lewat Beranda, lalu kembali ke chat: kartu jadi "Pantauan dihentikan".
    open_app()
    wait("Pantauan harga", exact=True)
    wait("Berhenti", exact=True)
    tap("Berhenti")
    wait("Hentikan pantauan?")
    shot("94-pantau-dialog-berhenti")
    tap("Berhenti")
    time.sleep(2)
    gone("Pantauan harga")
    tap("Lanjutkan chat")
    scroll_to("Pantauan dihentikan")
    shot("95-pantau-chat-dihentikan")

    # Tolak pengajuan baru supaya Nggak dipantau juga terverifikasi.
    ask("kabarin sekali lagi")
    scroll_to("Nggak usah")
    tap("Nggak usah")
    wait("Nggak dipantau")
    shot("96-pantau-ditolak")

    # Dialog Ubah dengan keyboard nyata sesudah percakapan panjang: Batal tidak menggeser, Setujui tetap utuh.
    ask("jawaban superpanjang")
    ask("kabarin kalau turun")
    header_bottom = node_bounds("Kembali", exact=True)[3]
    input_top = edit_text_bounds()[1]
    assert_in_visible_chat(
        [
            ("Logitech Pebble 2", False),
            ("Harga sekarang Rp373.000", False),
            ("Setujui", True),
            ("Ubah", True),
            ("Nggak usah", True),
        ],
        header_bottom,
        input_top,
    )
    gone("Ke pesan terbaru")
    before_card_y = node_bounds("Harga sekarang Rp373.000", last=True)[1]
    shot("96a-ubah-sebelum")

    # Buka dialog + keyboard, tutup keyboard, lalu Batal: kartu pengajuan tetap di tempatnya dengan tiga tombol.
    tap("Ubah")
    wait("Ubah pantauan harga")
    clear_watch_price()
    write("340000")
    assert keyboard_shown(), "Keyboard seharusnya terbuka saat mengisi batas harga di dialog Ubah"
    wait("Kabari kalau Rp340.000 atau kurang")
    shot("96b-ubah-keyboard")
    shell("input keyevent KEYCODE_BACK")
    time.sleep(1)
    assert not keyboard_shown(), "Keyboard seharusnya sudah tertutup"
    tap("30 hari")
    shot("96c-ubah-dialog")
    tap("Batal")
    time.sleep(1)
    after_batal_y = node_bounds("Harga sekarang Rp373.000", last=True)[1]
    assert abs(after_batal_y - before_card_y) <= 20, (
        f"Kartu pengajuan bergeser sesudah Batal: {before_card_y} -> {after_batal_y}"
    )
    assert_in_visible_chat(
        [
            ("Logitech Pebble 2", False),
            ("Harga sekarang Rp373.000", False),
            ("Setujui", True),
            ("Ubah", True),
            ("Nggak usah", True),
        ],
        header_bottom,
        input_top,
    )
    gone("Ke pesan terbaru")
    shot("96d-ubah-batal")

    # Jalur keyboard chat sedang terbuka: buka keyboard chat -> langsung tekan Ubah -> ketuk kolom harga -> Batal.
    chat_input = edit_text_bounds()
    shell(f"input tap {(chat_input[0] + chat_input[2]) // 2} {(chat_input[1] + chat_input[3]) // 2}")
    time.sleep(1)
    assert keyboard_shown(), "Keyboard chat seharusnya terbuka saat kolom ketik diketuk"
    lifted_input_top = edit_text_bounds()[1]
    assert lifted_input_top < input_top - 300, f"Kolom ketik chat tidak naik: {input_top} -> {lifted_input_top}"
    tap("Ubah")
    wait("Ubah pantauan harga")
    px, py = next(c for _, kind, c in nodes() if kind == "android.widget.EditText")
    shell(f"input tap {px} {py}")
    time.sleep(1)
    assert keyboard_shown(), "Keyboard dialog seharusnya terbuka saat kolom harga diketuk"
    tap("Batal")
    end = time.time() + 10
    while keyboard_shown() and time.time() < end:
        time.sleep(0.5)
    assert not keyboard_shown(), "Keyboard seharusnya tertutup sesudah Batal dari dialog"
    time.sleep(1)
    shot("96d2-ubah-keyboard-chat-batal")
    after_chat_kb_y = node_bounds("Harga sekarang Rp373.000", last=True)[1]
    assert abs(after_chat_kb_y - before_card_y) <= 20, (
        f"Kartu bergeser sesudah keyboard chat + Ubah + Batal: {before_card_y} -> {after_chat_kb_y}"
    )
    assert_in_visible_chat(
        [
            ("Logitech Pebble 2", False),
            ("Harga sekarang Rp373.000", False),
            ("Setujui", True),
            ("Ubah", True),
            ("Nggak usah", True),
        ],
        header_bottom,
        input_top,
    )
    gone("Ke pesan terbaru")

    # Jalur langsung saat keyboard dialog masih terbuka: isi harga, langsung tekan 30 hari lalu Setujui tanpa Back.
    tap("Ubah")
    wait("Ubah pantauan harga")
    clear_watch_price()
    write("340000")
    assert keyboard_shown(), "Keyboard seharusnya terbuka saat mengisi batas harga di dialog Ubah"
    tap("30 hari")
    tap("Setujui")
    end = time.time() + 10
    while keyboard_shown() and time.time() < end:
        time.sleep(0.5)
    assert not keyboard_shown(), "Keyboard seharusnya tertutup sesudah Setujui dari dialog"
    wait("Dipantau")
    time.sleep(1)
    shot("96e-ubah-disetujui")
    assert_in_visible_chat(
        [
            ("Logitech Pebble 2", False),
            ("Dipantau", True),
            ("Cek pertama Rp373.000", False),
            ("Dicek barusan", False),
        ],
        header_bottom,
        input_top,
    )
    gone("Ke pesan terbaru")

    # Font 200%: setelah Setujui dari dialog Ubah, status dan cek pertama tetap terlihat di area chat.
    shell("settings put system font_scale 2.0")
    time.sleep(3)
    ask("kabarin lagi ya")
    scroll_to("Ubah")
    header_200 = node_bounds("Kembali", exact=True)[3]
    input_200 = edit_text_bounds()[1]
    tap("Ubah")
    wait("Ubah pantauan harga")
    clear_watch_price()
    write("340000")
    assert keyboard_shown()
    shell("input keyevent KEYCODE_BACK")
    time.sleep(1)
    assert not keyboard_shown()
    tap("Setujui")
    wait("Dipantau")
    time.sleep(1)
    shot("96f-ubah-font-200-disetujui")
    assert_in_visible_chat(
        [
            ("Dipantau", True),
            ("Cek pertama Rp373.000", False),
        ],
        header_200,
        input_200,
    )
    shell("settings put system font_scale 1.0")
    time.sleep(3)

    # Bersihkan kedua pantauan aktif sebelum lanjut ke tes berikutnya.
    tap("Kembali")
    wait("Pantauan harga", exact=True)
    for _ in range(2):
        tap("Berhenti")
        wait("Hentikan pantauan?")
        tap("Berhenti")
        time.sleep(2)
    gone("Pantauan harga")
    tap("Lanjutkan chat")

    # Di aplikasi: jawaban promo panjang, buka ulang chat dari Beranda (poin 6), dan gulung manual saat mengalir (poin 4).
    ask("promo di aplikasi")
    time.sleep(1)
    shot("96g-pantau-promo-app")
    assert_proposal_buttons_clear(header_bottom, input_top)

    tap("Kembali")
    wait("Lanjutkan chat")
    tap("Lanjutkan chat")
    time.sleep(1)
    assert_proposal_buttons_clear(header_bottom, input_top)

    before = fake_server.Handler.answered
    write("promo mengalir ya")
    tap("Kirim")
    time.sleep(1.5)
    shell("input swipe 540 700 540 1600 400")
    time.sleep(0.5)
    shell("input swipe 540 700 540 1600 400")
    time.sleep(0.5)
    anchor_text, scrolled_y_before = first_chat_text(header_bottom, input_top - 100)
    wait_answer(before + 1)
    time.sleep(1)
    scrolled_y_after = node_bounds(anchor_text, exact=True)[1]
    assert abs(scrolled_y_after - scrolled_y_before) <= 20, (
        f"Posisi bacaan bergeser saat jawaban pengajuan selesai: {scrolled_y_before} -> {scrolled_y_after}"
    )
    assert find_node_bounds("Ke pesan terbaru", exact=True) is not None, (
        "User yang menggulung ke atas saat jawaban mengalir seharusnya tidak ditarik turun"
    )

    # Beranda tanpa pantauan (riwayat panjang) dibuka dari ikon, lalu pantauan disetujui di panel Share,
    # dan aplikasi dibuka lagi dari ikon: "Pantauan harga" harus langsung terlihat tanpa menggulung.
    for question in ("cek satu", "cek dua", "cek tiga"):
        tap("Chat baru")
        wait("Share barang dari")
        ask(question)
    tap("Kembali")
    wait("Riwayat cek", exact=True)
    gone("Pantauan harga")
    shell("input keyevent KEYCODE_HOME")
    time.sleep(1)
    open_app()
    wait("Riwayat cek", exact=True)
    gone("Pantauan harga")

    shop()
    share(SHARE_1)
    wait("Tutup panel")
    wait("Moondrop")
    ask("kabarin kalau turun")
    tap("Setujui")
    wait("Dipantau")
    tap("Tutup")
    closed("tombol Tutup sesudah setujui untuk cek Beranda")

    open_app()
    wait("Pantauan harga", exact=True)
    wait("Logitech Pebble 2")
    shot("96h-pantau-beranda-dari-ikon")
    tap("Berhenti")
    wait("Hentikan pantauan?")
    tap("Berhenti")
    time.sleep(2)
    gone("Pantauan harga")
    tap("Lanjutkan chat")


def phone_test_fixes():
    """Cek T-023: tombol ke bawah di jawaban panjang (selesai & saat mengalir), dan dua link pendek ke barang sama."""
    tap("Chat baru")
    wait("Share barang dari")
    ask("jawaban superpanjang")
    wait("Ke pesan terbaru")
    gone("Selesai, ini bagian paling bawah.")
    shot("97-ke-bawah-sebelum")
    tap("Ke pesan terbaru")
    time.sleep(1)
    wait("Selesai, ini bagian paling bawah.")
    gone("Ke pesan terbaru")
    shot("98-ke-bawah-sesudah")

    # Tekan tombol ke bawah saat jawaban masih mengalir: tetap sampai ujung bawah dan tombol hilang.
    tap("Chat baru")
    wait("Share barang dari")
    before = fake_server.Handler.answered
    write("jawaban superpanjang mengalir")
    tap("Kirim")
    tap("Ke pesan terbaru")
    wait_answer(before + 1)
    wait("Selesai, ini bagian paling bawah.")
    gone("Ke pesan terbaru")
    shot("99-ke-bawah-mengalir")

    # Dua link pendek berbeda ke barang yang sama tetap satu kartu.
    shop()
    share(SHARE_1)
    wait("Tutup panel")
    wait("Moondrop")
    assert len([n for n in nodes() if n[0] == "Hapus"]) == 1
    share("Cek barang sama https://tk.tokopedia.com/DUPLIKAT1/")
    time.sleep(3)
    wait("Moondrop")
    gone("Maksimal tiga barang")
    assert len([n for n in nodes() if n[0] == "Hapus"]) == 1, "Link pendek kedua ke barang sama seharusnya dibuang"
    shot("100-duplikat-tetap-satu")
    share(SHARE_2)
    wait("Handsfree")
    assert len([n for n in nodes() if n[0] == "Hapus"]) == 2
    tap("Tutup")
    closed("tombol Tutup sesudah cek duplikat")


def full_screen():
    """SHOW_AS_PANEL = false di ShareActivity: jalan mundur kalau panelnya bermasalah."""
    adb("install", "-r", str(ROOT / "layar-penuh.apk"))
    shop()
    share(SHARE_1)
    wait("Hapus")
    gone("Tutup panel")
    shot("45-layar-penuh")
    tap("Tutup")
    closed("tombol Tutup di layar penuh")


def missing_key():
    """APK tanpa kunci, seperti yang bisa diunduh dari Actions."""
    adb("install", "-r", str(ROOT / "tanpa-kunci.apk"))
    shell(f"pm clear {PACKAGE}")
    open_app()
    tap("Mulai")
    tap("Pengaturan")
    wait("Kunci API belum diisi")
    shot("73-pengaturan-tanpa-kunci")
    tap("Kembali")
    tap("Chat dengan SiPasti")
    wait("Kunci API belum diisi")
    shot("21-tanpa-kunci")


def previews():
    """Membuka tiap @Preview, sama seperti yang tampil di Android Studio."""
    source = ROOT / "app/src/main/java"
    for file in sorted(source.rglob("*.kt")):
        text = file.read_text()
        package = re.search(r"^package (\S+)", text)[1]
        for name in re.findall(r"@Preview[^\n]*\n@Composable\nprivate fun (\w+)", text):
            shell(
                f"am start -S -n {PACKAGE}/androidx.compose.ui.tooling.PreviewActivity "
                f"--es composable {package}.{file.stem}Kt.{name}"
            )
            time.sleep(2.5)
            shot(f"preview-{name}")
    crashes = shell("logcat -d -b crash")
    assert PACKAGE not in crashes, crashes


if __name__ == "__main__":
    SDK = int(shell("getprop ro.build.version.sdk"))
    server = fake_server.start()
    for name in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        shell(f"settings put global {name} 0")
    shell("settings put secure show_ime_with_hard_keyboard 1")
    # Tanpa ini dialog "Launcher isn't responding" bisa muncul terus dan menelan ketukan.
    # Android baru membaca setelannya waktu konfigurasi berubah, jadi ukuran font diubah sebentar.
    shell("settings put global hide_error_dialogs 1; settings put system font_scale 1.1")
    time.sleep(3)
    shell("settings put system font_scale 1.0")
    adb("install", "-r", str(ROOT / "app/build/outputs/apk/debug/app-debug.apk"))
    shell("logcat -b crash -c", check=False)
    # Emulator yang baru menyala masih sibuk sendiri, dan ketukan pertama bisa hilang.
    end = time.time() + 180
    while float(shell("cat /proc/loadavg").split()[0]) > 4 and time.time() < end:
        time.sleep(5)
    try:
        flow()
        error_flow(server)
        share_panel()
        chat_actions()
        new_chat()
        price_watch()
        phone_test_fixes()
        full_screen()
        # Preview tidak bergantung pada versi Android, jadi cukup sekali.
        if SDK == 35:
            previews()
        missing_key()
    except Exception:
        shot("GAGAL")
        raise
    finally:
        SHOTS.mkdir(exist_ok=True)
        (SHOTS / "activities.txt").write_bytes(adb("shell", "dumpsys activity activities", check=False))
        (SHOTS / "layar-terakhir.xml").write_bytes(adb("shell", "cat /sdcard/ui.xml", check=False))
        (SHOTS / "logcat.txt").write_bytes(adb("logcat", "-d", "-t", "3000", check=False))
        (SHOTS / "requests.txt").write_text("\n".join(map(str, fake_server.Handler.requests)))
    print("SEMUA LANGKAH SELESAI")
