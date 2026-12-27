const CARD_PROPERTIES = {
  title: { type: "string" },
  price_idr: { type: "integer", nullable: true, description: "Harga varian yang dibuka. Shopee tidak menampilkan harga, jadi `null`." },
  price_min_idr: { type: "integer", nullable: true, description: "Terisi kalau harganya tergantung varian" },
  price_max_idr: { type: "integer", nullable: true },
  variant: { type: "string", nullable: true, description: "Varian yang harganya `price_idr`" },
  marketplace: { type: "string", example: "Tokopedia" },
  shop: { type: "string", nullable: true },
  rating: { type: "number", nullable: true, example: 4.9 },
  rating_count: { type: "integer", nullable: true, description: "Jumlah yang memberi bintang, bukan jumlah ulasan tertulis" },
  url: { type: "string" },
  image_url: { type: "string", nullable: true },
} as const;
const CARD_FIELDS = Object.keys(CARD_PROPERTIES);

const errorResponse = (description: string) => ({
  description,
  content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
});

const CHAT_ERRORS = {
  "401": errorResponse("Header X-API-Key tidak ada atau tidak valid"),
  "404": errorResponse("`session_id` tidak ditemukan atau sudah kedaluwarsa (`SESSION_NOT_FOUND`)"),
  "422": {
    description: "Isi permintaan tidak valid",
    content: { "application/json": { schema: { $ref: "#/components/schemas/ValidationErrorResponse" } } },
  },
  "429": errorResponse("Terlalu banyak permintaan; lihat header `Retry-After`"),
  "503": errorResponse("Database mati saat melanjutkan chat (`DATABASE_UNAVAILABLE`), atau server belum punya model (`LLM_UNAVAILABLE`)"),
};

const CHAT_REQUEST_BODY = {
  required: true,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ChatRequest" },
      examples: {
        bandingkan: {
          summary: "Bandingkan dua barang",
          value: {
            message: "mending mana buat home server?",
            links: [{ url: "https://tk.tokopedia.com/ZStLTusPV/" }, { url: "https://tk.tokopedia.com/ZStLTyXdv/" }],
          },
        },
        lanjutan: {
          summary: "Pesan lanjutan",
          value: { session_id: "ses_replace_with_returned_session_id", message: "garansinya gimana?" },
        },
      },
    },
  },
};

export function buildOpenApiSpec() {
  return {
    openapi: "3.0.3",
    info: {
      title: "SiPasti API",
      version: "2.0.0",
      description:
        "Backend SiPasti: asisten yang membantu memutuskan sebelum checkout. Satu endpoint chat untuk pesan pertama maupun lanjutan. Semua endpoint `/api/v1/*` butuh header `X-API-Key` dan dibatasi per IP (bawaan 15 permintaan/menit). Simpan `session_id` dari respons pertama dan kirim lagi di pesan berikutnya (berlaku 7 hari sejak terakhir dipakai).",
    },
    servers: [
      {
        url: "/",
        description: "Current server",
      },
    ],
    tags: [
      { name: "System", description: "Status layanan, database, & konfigurasi runtime" },
      { name: "Chat", description: "Tanya jawab soal barang (JSON & SSE) dan kartu produk" },
      { name: "Devices", description: "Identifikasi perangkat & spesifikasi dari foto (Vision)" },
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
          description: "Masukkan `SIPASTI_API_KEY` untuk mengakses endpoint `/api/v1/*`.",
        },
      },
      schemas: {
        ProductCard: {
          type: "object",
          description: "Data satu barang. Semua isinya diambil dari halaman barangnya, bukan dari tulisan model.",
          required: [...CARD_FIELDS],
          properties: CARD_PROPERTIES,
        },
        ChatRequest: {
          type: "object",
          description:
            "Minimal satu dari `message`, `links`, atau `image_base64`. Tanpa `session_id` chat baru dimulai.",
          properties: {
            session_id: { type: "string", nullable: true, example: "ses_abc123" },
            message: { type: "string", maxLength: 4000, example: "mending mana buat home server?" },
            links: {
              type: "array",
              maxItems: 3,
              description:
                "Barang yang dilampirkan sebagai kartu, di pesan mana pun. Link yang diketik di `message` juga dibaca.",
              items: {
                type: "object",
                required: ["url"],
                properties: {
                  url: { type: "string", example: "https://tk.tokopedia.com/ZStLTusPV/" },
                  text: { type: "string", nullable: true, description: "Teks yang ikut dibagikan toko bersama link-nya" },
                },
              },
            },
            image_base64: { type: "string", nullable: true, description: "Foto (data URL atau base64)" },
            about_user: {
              type: "array",
              nullable: true,
              maxItems: 30,
              items: { type: "string", maxLength: 200 },
              description:
                "Catatan soal user yang disimpan aplikasi, dari `about_user` di respons sebelumnya. Kalau dikirim, menggantikan yang diingat chat ini, jadi yang sudah dihapus user ikut hilang.",
              example: ["HP: Samsung A54"],
            },
          },
        },
        ChatResponse: {
          type: "object",
          required: ["session_id", "answer", "cards", "sources", "suggestions", "about_user"],
          properties: {
            session_id: {
              type: "string",
              nullable: true,
              description: "`null` jika chat tidak tersimpan (database mati): jawabannya bisa dibaca, tapi tidak bisa dilanjutkan.",
            },
            answer: {
              type: "string",
              description: "Teks bebas dengan Markdown ringan (tebal, miring, daftar, link).",
              example: "**Ambil yang ThinkCentre.** Yang Rp1.000.000 itu belum termasuk RAM dan SSD.",
            },
            cards: {
              type: "array",
              maxItems: 4,
              items: { $ref: "#/components/schemas/ProductCard" },
              description: "Barang yang disarankan atau dibandingkan di jawaban ini. Boleh kosong.",
            },
            sources: {
              type: "array",
              description: "Halaman yang benar-benar dibuka untuk jawaban ini. Boleh kosong.",
              items: {
                type: "object",
                required: ["title", "url"],
                properties: { title: { type: "string" }, url: { type: "string" } },
              },
            },
            suggestions: {
              type: "array",
              maxItems: 3,
              items: { type: "string" },
              description: "Pesan lanjutan yang bisa langsung dikirim user. Boleh kosong.",
              example: ["ada yang lebih murah?"],
            },
            about_user: {
              type: "array",
              items: { type: "string" },
              maxItems: 30,
              description:
                "Semua catatan soal user sekarang. Simpan di perangkat dan kirim lagi di pesan berikutnya, juga di chat baru. Server tidak menyimpannya di luar chat ini.",
              example: ["HP: Samsung A54", "Budget biasanya mentok Rp600.000"],
            },
          },
        },
        PreviewRequest: {
          type: "object",
          description: "Isi `url`, atau `raw_text` berisi teks Share yang ada link-nya.",
          properties: {
            url: { type: "string", nullable: true },
            raw_text: { type: "string", nullable: true },
          },
        },
        PreviewResponse: {
          type: "object",
          required: [...CARD_FIELDS, "name_found", "page_status"],
          properties: {
            ...CARD_PROPERTIES,
            title: { type: "string", nullable: true },
            marketplace: { type: "string", nullable: true },
            url: { type: "string", nullable: true },
            name_found: { type: "boolean", description: "`false`: minta user mengetik nama barangnya" },
            page_status: {
              type: "string",
              enum: ["read", "unreadable", "gone", "no_link"],
              description: "`gone`: toko menjawab produknya sudah tidak ada. `unreadable`: halamannya menolak dibaca.",
            },
          },
        },
        IdentifyDeviceResponse: {
          type: "object",
          required: ["device_name", "category", "specs", "analysis_mode"],
          properties: {
            device_name: { type: "string", example: "Lenovo ThinkPad X1 Carbon Gen 9" },
            category: { type: "string", example: "Laptop" },
            specs: {
              type: "object",
              additionalProperties: { type: "string" },
              example: {
                input_voltage: "20V",
                input_current: "3.25A",
                wattage_w: "65W",
                recommended_charger: "65W USB-C PD",
              },
            },
            analysis_mode: {
              type: "string",
              enum: ["live", "mock"],
              example: "live",
            },
          },
        },
        HealthResponse: {
          type: "object",
          required: [
            "ok",
            "database_configured",
            "database_ok",
            "api_key_required",
            "rate_limit_max_requests",
            "tavily_configured",
            "llm_configured",
            "llm_provider",
            "llm_model",
            "vision_model",
            "analysis_mode",
          ],
          properties: {
            ok: { type: "boolean", example: true },
            database_configured: { type: "boolean", example: true },
            database_ok: { type: "boolean", example: true },
            api_key_required: { type: "boolean", example: true },
            rate_limit_max_requests: { type: "integer", example: 15 },
            tavily_configured: { type: "boolean", example: true },
            llm_configured: { type: "boolean", example: true },
            llm_provider: {
              type: "string",
              enum: ["gemini", "openai", "openrouter", "arnict"],
              example: "arnict",
            },
            llm_model: {
              type: "string",
              example: "deepseek/deepseek-v4.1-flash-1214-abliterated",
            },
            vision_model: {
              type: "string",
              example: "deepseek/deepseek-v4.1-flash-1214-abliterated",
            },
            analysis_mode: { type: "string", enum: ["live", "mock"], example: "live" },
            search_usage: {
              type: "object",
              nullable: true,
              description:
                "Pemakaian pencarian bulan ini (UTC) menurut hitungan server sendiri; `null` jika database tidak bisa dibaca.",
              properties: {
                month: { type: "string", example: "2026-12" },
                credits: { type: "number", example: 42.6 },
                searches: { type: "integer", example: 38 },
                pages: { type: "integer", example: 23 },
                cache_hits: { type: "integer", example: 57 },
              },
            },
            search_paused: {
              type: "boolean",
              description: "`true` saat kuota pencarian habis dan provider sedang tidak dipanggil.",
              example: false,
            },
          },
        },
        ErrorResponse: {
          type: "object",
          properties: {
            error: { type: "string", example: "Session not found or expired. Please start a new chat." },
            code: { type: "string", example: "SESSION_NOT_FOUND" },
            detail: { type: "string" },
          },
        },
        ValidationErrorResponse: {
          type: "object",
          properties: {
            detail: { type: "string", example: "Validation error" },
            errors: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  path: { type: "string", example: "message" },
                  message: {
                    type: "string",
                    example: "At least one of 'message', 'links', or 'image_base64' must be provided.",
                  },
                },
              },
            },
          },
        },
      },
    },
    paths: {
      "/health": {
        get: {
          tags: ["System"],
          summary: "Cek kesehatan backend, database, & konfigurasi aktif",
          description:
            "Mengembalikan status layanan, konektivitas PostgreSQL (`database_configured`, `database_ok`), mode analisis (`live`/`mock`), provider LLM/Vision, dan status rate-limit/API key tanpa menampilkan secret.",
          security: [],
          responses: {
            "200": {
              description: "Status layanan",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthResponse" },
                },
              },
            },
          },
        },
      },
      "/api/v1/chat": {
        post: {
          tags: ["Chat"],
          summary: "Kirim pesan dan tunggu jawaban lengkapnya",
          description:
            "Pesan pertama maupun lanjutan. Asistennya membuka link, membaca ulasan, dan mencari sendiri seperlunya: maksimal 12 langkah, biasanya 5-30 detik, paling lama 75 detik.",
          security: [{ ApiKeyAuth: [] }],
          requestBody: CHAT_REQUEST_BODY,
          responses: {
            "200": {
              description: "Jawabannya",
              content: { "application/json": { schema: { $ref: "#/components/schemas/ChatResponse" } } },
            },
            ...CHAT_ERRORS,
            "502": errorResponse("Jawabannya gagal dibuat (`CHAT_FAILED`)"),
          },
        },
      },
      "/api/v1/chat/stream": {
        post: {
          tags: ["Chat"],
          summary: "Kirim pesan dan terima jawabannya selagi ditulis (SSE)",
          description:
            "Permintaan yang sama dengan `/api/v1/chat`. Kesalahan sesi dijawab dengan HTTP 404/503 sebelum stream dibuka. Event:\n\n- `step` `{id, status, message}`: yang sedang dikerjakan. `status` `running` lalu `done` dengan `id` yang sama; `message` bisa berubah, jadi ganti teksnya.\n- `text` `{delta}`: potongan jawaban, disambung ke yang sudah ada.\n- `reset` `{}`: buang teks yang sudah tampil; itu catatan di antara dua langkah, bukan jawaban.\n- `done`: `ChatResponse` lengkap, selalu yang terakhir kalau berhasil.\n- `error` `{error, code}`: gagal di tengah jalan.",
          security: [{ ApiKeyAuth: [] }],
          requestBody: CHAT_REQUEST_BODY,
          responses: {
            "200": {
              description: "Stream SSE",
              content: {
                "text/event-stream": {
                  schema: { type: "string" },
                  example:
                    'event: step\ndata: {"id":1,"status":"running","message":"Membuka tokopedia.com"}\n\nevent: step\ndata: {"id":1,"status":"done","message":"Membaca Lenovo ThinkCentre M710q"}\n\nevent: text\ndata: {"delta":"Ambil yang "}\n\nevent: done\ndata: {"session_id":"ses_...","answer":"Ambil yang ...","cards":[],"sources":[],"suggestions":[],"about_user":[]}\n\n',
                },
              },
            },
            ...CHAT_ERRORS,
          },
        },
      },
      "/api/v1/preview": {
        post: {
          tags: ["Chat"],
          summary: "Lihat produk dari link atau teks Share, sebelum bertanya",
          description:
            "Membuka halaman produknya dan mengembalikan nama, foto, harga, dan toko untuk kartu produk. Tidak memanggil model. Halaman yang sama dipakai lagi oleh `/api/v1/chat`.",
          security: [{ ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/PreviewRequest" } },
            },
          },
          responses: {
            "200": {
              description: "Produknya, atau keterangan kenapa tidak terbaca",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/PreviewResponse" } },
              },
            },
            ...Object.fromEntries(
              [
                ["401", "Header X-API-Key tidak ada atau tidak valid"],
                ["422", "Tidak ada `url` maupun `raw_text`"],
                ["429", "Terlalu banyak permintaan"],
              ].map(([status, description]) => [
                status,
                {
                  description,
                  content: {
                    "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
                  },
                },
              ]),
            ),
          },
        },
      },
      "/api/v1/identify-device": {
        post: {
          tags: ["Devices"],
          summary: "Identifikasi perangkat & spesifikasi dari foto (Vision)",
          description:
            "Menerima unggahan gambar `multipart/form-data` (misalnya foto stiker/label bawah laptop atau perangkat) maksimal 10 MB, lalu mengekstrak nama perangkat, kategori, serta spesifikasi listrik/watt (otomatis menghitung `wattage_w` dari V × A bila nilai label rusak) via Vision model.",
          security: [{ ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["file"],
                  properties: {
                    file: {
                      type: "string",
                      format: "binary",
                      description: "Foto perangkat atau label spesifikasi (PNG/JPEG/WebP, maks 10 MB)",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Hasil identifikasi perangkat",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/IdentifyDeviceResponse" },
                },
              },
            },
            "400": {
              description: "Field `file` tidak ada atau kosong",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": {
              description: "Header X-API-Key tidak ada atau tidak valid",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "413": {
              description: "Ukuran file melebihi batas 10 MB",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "429": {
              description: "Melebihi batas rate limit per-IP",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
    },
  } as const;
}

export function renderSwaggerUiHtml(): string {
  return `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SiPasti API — Swagger UI</title>
    <link
      rel="stylesheet"
      href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css"
    />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: #fafafa;
      }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = function () {
        window.ui = SwaggerUIBundle({
          url: "/openapi.json",
          dom_id: "#swagger-ui",
          deepLinking: true,
          persistAuthorization: true,
          tryItOutEnabled: true,
          presets: [
            SwaggerUIBundle.presets.apis,
            SwaggerUIBundle.SwaggerUIStandalonePreset,
          ],
        });
      };
    </script>
  </body>
</html>
`;
}
