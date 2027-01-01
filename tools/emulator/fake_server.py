"""Server SiPasti tiruan untuk tes emulator. Isinya jawaban asli yang direkam di app/src/test/resources/fixtures."""

from datetime import datetime, timedelta, timezone
import json
import pathlib
import re
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FIXTURES = pathlib.Path(__file__).parents[2] / "app/src/test/resources/fixtures"
KEY = "kunci-tiruan"
PORT = 8080
MAX_ACTIVE_WATCHES = 5
VALID_DAYS = {7, 14, 30}
PROPOSAL_PRODUCT = {
    "title": "Logitech Pebble 2 M350s Silent Bluetooth Mouse - White",
    "price_idr": 373000,
    "variant": "White",
    "marketplace": "Tokopedia",
    "shop": "Logitech Official Store",
    "url": "https://www.tokopedia.com/contoh/logitech-pebble-2",
}
PROPOSAL_OTHER_PRODUCT = {
    "title": "Logitech M331 Silent Plus Wireless Mouse - Black",
    "price_idr": 249000,
    "variant": "Black",
    "marketplace": "Tokopedia",
    "shop": "Logitech Store Alternatif",
    "url": "https://www.tokopedia.com/contoh/logitech-m331",
}


def iso_utc(dt=None):
    value = dt or datetime.now(timezone.utc)
    return value.strftime("%Y-%m-%dT%H:%M:%S.") + f"{value.microsecond // 1000:03d}Z"


def valid_uuid(value):
    if not value:
        return False
    try:
        uuid.UUID(value)
        return True
    except ValueError:
        return False


class Handler(BaseHTTPRequestHandler):
    lock = threading.Lock()
    requests = []  # (path, body), dibaca oleh run.py
    feedback_status = 204  # diubah run.py untuk mencoba yang gagal
    answered = 0  # jawaban yang sudah terkirim sampai selesai
    proposals = {}  # id -> proposal dict
    watches = {}  # id -> {"device_id": str, "watch": dict, "created": float}
    next_check_price = None  # diubah run.py untuk simulasi perubahan harga saat Cek sekarang

    @classmethod
    def reset_watches(cls):
        with cls.lock:
            cls.proposals.clear()
            cls.watches.clear()
            cls.next_check_price = None

    @classmethod
    def set_next_check_price(cls, price):
        with cls.lock:
            cls.next_check_price = price

    @classmethod
    def make_watch_reached(cls, watch_id=None, price=335000):
        """Membuat pantauan aktif mencapai batas harga, untuk menguji notifikasi di belakang layar."""
        now = iso_utc()
        with cls.lock:
            if watch_id is not None:
                entry = cls.watches.get(watch_id)
            else:
                active = [e for e in cls.watches.values() if e["watch"]["status"] == "active"]
                active.sort(key=lambda e: e["created"], reverse=True)
                entry = active[0] if active else None
            if entry is None:
                raise RuntimeError("Tidak ada pantauan aktif untuk dibuat tercapai")
            watch = entry["watch"]
            watch["last_price_idr"] = price
            watch["status"] = "reached"
            watch["last_checked_at"] = now
            watch["next_check_at"] = None
            watch["reached_at"] = now
            return watch["id"]

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw) if raw else {}

    def require_api_key(self):
        if self.headers.get("X-API-Key") != KEY:
            self.reply(401, (FIXTURES / "error-401.json").read_bytes())
            return False
        return True

    def require_device_id(self):
        device_id = self.headers.get("X-Device-Id", "")
        if not valid_uuid(device_id):
            self.reply_json(400, {"error": "X-Device-Id required", "code": "DEVICE_ID_REQUIRED"})
            return None
        return device_id

    def do_GET(self):
        Handler.requests.append((self.path, {}))
        if not self.require_api_key():
            return
        if self.path == "/api/v1/watches":
            device_id = self.require_device_id()
            if not device_id:
                return
            with Handler.lock:
                owned = [e for e in Handler.watches.values() if e["device_id"] == device_id]
                owned.sort(key=lambda e: (e["watch"]["status"] != "active", -e["created"]))
                items = [dict(e["watch"]) for e in owned]
            return self.reply_json(200, {"watches": items})
        self.reply_json(404, {"error": "not found"})

    def do_DELETE(self):
        Handler.requests.append((self.path, {}))
        if not self.require_api_key():
            return
        match = re.fullmatch(r"/api/v1/watches/([^/]+)", self.path)
        if match:
            device_id = self.require_device_id()
            if not device_id:
                return
            watch_id = match.group(1)
            with Handler.lock:
                entry = Handler.watches.get(watch_id)
                if entry and entry["device_id"] == device_id:
                    del Handler.watches[watch_id]
            self.send_response(204)
            return self.end_headers()
        self.reply_json(404, {"error": "not found"})

    def do_POST(self):
        body = self.read_json_body()
        Handler.requests.append((self.path, body))
        if not self.require_api_key():
            return
        if self.path == "/api/v1/preview":
            time.sleep(1)
            name = (
                "preview-tokopedia-1.json"
                if "ZStLt9VgT" in body["url"] or "DUPLIKAT1" in body["url"]
                else "preview-tokopedia-2.json"
            )
            return self.reply(200, (FIXTURES / name).read_bytes())
        if self.path == "/api/v1/feedback":
            if Handler.feedback_status == 204:
                self.send_response(204)
                return self.end_headers()
            return self.reply(Handler.feedback_status, b'{"error": "x", "code": "DATABASE_UNAVAILABLE"}')

        watch_match = re.fullmatch(r"/api/v1/watches/([^/]+)/(approve|reject|check)", self.path)
        if watch_match:
            return self.handle_watch_post(watch_match.group(1), watch_match.group(2), body)

        message = body.get("message", "").lower()
        if "promo" in message:
            return self.stream_proposal(promo=True, pause_mid="mengalir" in message)
        if "superpanjang" in message:
            return self.stream_long(pause_mid="mengalir" in message)
        if "kabarin" in message:
            return self.stream_proposal(include_other_card="350" in message)
        self.stream("stream-banding.txt" if body.get("session_id") or "panjang" in body["message"] else "stream-tanya.txt")

    def handle_watch_post(self, watch_id, action, body):
        device_id = self.require_device_id()
        if not device_id:
            return

        if action == "reject":
            with Handler.lock:
                Handler.proposals.pop(watch_id, None)
            self.send_response(204)
            return self.end_headers()

        if action == "approve":
            now = datetime.now(timezone.utc)
            with Handler.lock:
                existing = Handler.watches.get(watch_id)
                if existing:
                    if existing["device_id"] == device_id:
                        watch = existing["watch"]
                        if "target_price_idr" in body:
                            watch["target_price_idr"] = body["target_price_idr"]
                        if "days" in body and body["days"] in VALID_DAYS:
                            watch["ends_at"] = iso_utc(now + timedelta(days=body["days"]))
                        watch["last_checked_at"] = iso_utc(now)
                        return self.reply_json(200, watch)
                    return self.reply_json(404, {"error": "not found", "code": "WATCH_NOT_FOUND"})

                proposal = Handler.proposals.get(watch_id)
                if proposal is None:
                    return self.reply_json(404, {"error": "not found", "code": "WATCH_NOT_FOUND"})

                active_count = sum(
                    1
                    for e in Handler.watches.values()
                    if e["device_id"] == device_id and e["watch"]["status"] == "active"
                )
                if active_count >= MAX_ACTIVE_WATCHES:
                    return self.reply_json(409, {"error": "limit reached", "code": "WATCH_LIMIT"})

                target_price = body.get("target_price_idr", proposal["target_price_idr"])
                days = body.get("days", proposal["days"])
                if not isinstance(target_price, int) or not (1 <= target_price <= 2_000_000_000):
                    return self.reply_json(422, {"error": "invalid target_price_idr"})
                if days not in VALID_DAYS:
                    return self.reply_json(422, {"error": "invalid days"})

                del Handler.proposals[watch_id]
                start_price = proposal["product"]["price_idr"]
                watch = {
                    "id": watch_id,
                    "status": "active",
                    "product": dict(proposal["product"]),
                    "start_price_idr": start_price,
                    "target_price_idr": target_price,
                    "last_price_idr": start_price,
                    "check_every_hours": proposal["check_every_hours"],
                    "approved_at": iso_utc(now),
                    "last_checked_at": iso_utc(now),
                    "next_check_at": iso_utc(now + timedelta(hours=proposal["check_every_hours"])),
                    "ends_at": iso_utc(now + timedelta(days=days)),
                    "reached_at": None,
                }
                Handler.watches[watch_id] = {"device_id": device_id, "watch": watch, "created": time.time()}
            return self.reply_json(200, watch)

        if action == "check":
            now = iso_utc()
            with Handler.lock:
                entry = Handler.watches.get(watch_id)
                if not entry or entry["device_id"] != device_id:
                    return self.reply_json(404, {"error": "not found", "code": "WATCH_NOT_FOUND"})
                watch = entry["watch"]
                watch["last_checked_at"] = now
                if Handler.next_check_price is not None:
                    watch["last_price_idr"] = Handler.next_check_price
                    Handler.next_check_price = None
                    if watch["last_price_idr"] <= watch["target_price_idr"]:
                        watch["status"] = "reached"
                        watch["next_check_at"] = None
                        watch["reached_at"] = now
                result = dict(watch)
            return self.reply_json(200, result)

    def reply(self, status, data):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def reply_json(self, status, payload):
        self.reply(status, json.dumps(payload).encode())

    def stream_long(self, pause_mid=False):
        paragraphs = [
            f"Paragraf {i}: perbandingan detail kualitas suara, kenyamanan kabel, dan daya tahan produk untuk pemakaian harian supaya melampaui tinggi satu layar penuh."
            for i in range(1, 17)
        ]
        paragraphs.append("Selesai, ini bagian paling bawah.")
        full_answer = "\n\n".join(paragraphs)
        done_payload = {
            "session_id": "ses_panjang",
            "answer": full_answer,
            "cards": [],
            "sources": [],
            "suggestions": [],
            "proposal": None,
        }
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        self.wfile.write(b'event: step\ndata: {"id":1,"status":"running","message":"Menyusun perbandingan"}\n\n')
        self.wfile.flush()
        time.sleep(0.2)
        for idx, paragraph in enumerate(paragraphs):
            chunk = paragraph if idx == 0 else "\n\n" + paragraph
            self.wfile.write(f'event: text\ndata: {json.dumps({"delta": chunk})}\n\n'.encode())
            self.wfile.flush()
            if pause_mid and idx == 11:
                time.sleep(4.5)
            else:
                time.sleep(0.05)
        self.wfile.write(f"event: done\ndata: {json.dumps(done_payload)}\n\n".encode())
        self.wfile.flush()
        Handler.answered += 1

    def stream_proposal(self, include_other_card=False, promo=False, pause_mid=False):
        now = datetime.now(timezone.utc)
        proposal_id = str(uuid.uuid4())
        proposal = {
            "id": proposal_id,
            "type": "price_watch",
            "product": dict(PROPOSAL_PRODUCT),
            "target_price_idr": 320000 if promo else 350000,
            "check_every_hours": 6,
            "days": 14,
            "expires_at": iso_utc(now + timedelta(hours=24)),
        }
        with Handler.lock:
            Handler.proposals[proposal_id] = proposal

        if promo:
            part_1 = (
                "Sekarang harganya memang masih di atas batasmu, jadi aku siapkan pengajuan pantauan "
                "untuk varian White dengan batas Rp320.000. Tekan Setujui di kartu di bawah kalau mau, "
                "karena sebelum itu belum ada yang berjalan."
            )
            part_2 = (
                "\n\nSiPasti cuma bisa memantau harga publiknya, sekarang Rp373.000. "
                "Harga di aplikasimu saat share Rp348.000, dan promo akunmu itu nggak ikut terpantau, "
                "jadi bisa saja di aplikasimu sudah turun duluan tanpa aku kabari."
            )
            answer = part_1 + part_2
            sources = [{"title": "Logitech Pebble 2 M350s - Tokopedia", "url": PROPOSAL_PRODUCT["url"]}]
        else:
            answer = (
                "Harga Logitech Pebble 2 M350s sekarang **Rp373.000**. "
                "Aku bisa ajukan pantauan kalau harganya turun ke **Rp350.000** atau kurang, "
                "setujui dulu lewat kartu di bawah ya."
            )
            part_1 = answer
            part_2 = ""
            sources = []
        cards = [dict(PROPOSAL_PRODUCT)]
        if include_other_card:
            cards.append(dict(PROPOSAL_OTHER_PRODUCT))
        done_payload = {
            "session_id": "ses_pantau",
            "answer": answer,
            "cards": cards,
            "sources": sources,
            "suggestions": [],
            "proposal": proposal,
        }
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        for event in (
            'event: step\ndata: {"id":1,"status":"running","message":"Membuka halaman produk"}',
            'event: step\ndata: {"id":1,"status":"done","message":"Membaca Logitech Pebble 2 M350s"}',
            f'event: text\ndata: {json.dumps({"delta": part_1})}',
        ):
            self.wfile.write((event + "\n\n").encode())
            self.wfile.flush()
            time.sleep(0.3)
        if part_2:
            if pause_mid:
                time.sleep(4.5)
            self.wfile.write(f'event: text\ndata: {json.dumps({"delta": part_2})}\n\n'.encode())
            self.wfile.flush()
            time.sleep(0.3)
        self.wfile.write(f"event: done\ndata: {json.dumps(done_payload)}\n\n".encode())
        self.wfile.flush()
        Handler.answered += 1

    def stream(self, name):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        # Jawaban salah yang ditarik lagi dengan `reset`, seperti di server asli.
        wrong = 'event: text\ndata: {"delta":"TEKS YANG DITARIK"}\n\nevent: reset\ndata: {}\n\n'
        events = [wrong] + (FIXTURES / name).read_text().split("\n\n")
        for event in events:
            self.wfile.write((event.strip() + "\n\n").encode())
            self.wfile.flush()
            time.sleep(1.5 if "event: step" in event else 0.15)
        Handler.answered += 1

    def log_message(self, *args):
        pass


def start():
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server
