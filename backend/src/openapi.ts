export function buildOpenApiSpec() {
  return {
    openapi: "3.0.3",
    info: {
      title: "SiPasti API",
      version: "1.1.0",
      description:
        "Backend asisten kecocokan pra-pembelian untuk aplikasi Android SiPasti dengan penyimpanan sesi chat persisten di PostgreSQL. Semua endpoint di bawah `/api/v1/*` memerlukan header autentikasi `X-API-Key` dan dilindungi rate limit per-IP (default 15 request/menit). Simpan `session_id` dari respons pertama dan kirim kembali bersama `question` (dan opsional `image_base64`) untuk menjawab klarifikasi atau mengirim pertanyaan lanjutan tentang produk yang sama (produk terkunci per sesi, berlaku 7 hari sejak pemakaian terakhir).",
    },
    servers: [
      {
        url: "/",
        description: "Current server",
      },
    ],
    tags: [
      { name: "System", description: "Status layanan, database, & konfigurasi runtime" },
      { name: "Analysis", description: "Analisis kecocokan produk & sesi lanjutan (REST & SSE)" },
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
        UserProfile: {
          type: "object",
          properties: {
            height_cm: { type: "number", nullable: true, example: 173 },
            weight_kg: { type: "number", nullable: true, example: 68 },
            budget_idr: { type: "integer", nullable: true, example: 350000 },
            devices: {
              type: "array",
              items: { type: "string" },
              example: ["Lenovo IdeaPad 3", "Samsung Galaxy A54"],
            },
            notes: {
              type: "string",
              nullable: true,
              example: "Sering kerja di kafe sambil cas bareng",
            },
          },
        },
        ConversationMessage: {
          type: "object",
          required: ["role", "content"],
          properties: {
            role: { type: "string", enum: ["user", "assistant"] },
            content: { type: "string" },
          },
        },
        AnalyzeRequest: {
          type: "object",
          description:
            "Untuk chat baru (tanpa `session_id`), minimal satu dari `url`, `raw_text`, atau `image_base64` wajib diisi. Untuk melanjutkan chat yang sudah ada, kirim `session_id` + `question` (opsional `image_base64` atau `profile`). Link atau nama produk lain di sesi yang sama dianggap pembanding; sesi baru dibuka hanya kalau pengguna jelas ingin mengecek produk lain itu, dan `session_id` di respons akan berbeda.",
          properties: {
            session_id: {
              type: "string",
              nullable: true,
              description:
                "ID sesi tak tertebak dari respons sebelumnya (`ses_...`). Kirim ini untuk menjawab klarifikasi atau bertanya lanjutan tentang produk yang terkunci di sesi tersebut.",
              example: "ses_example_token_from_previous_response",
            },
            url: {
              type: "string",
              nullable: true,
              description: "URL produk atau shortlink marketplace (Tokopedia, Shopee, Blibli, Steam, dll.)",
            },
            raw_text: {
              type: "string",
              nullable: true,
              description:
                "Judul/deskripsi produk, atau seluruh teks Share dari marketplace. Tanpa `url`, link marketplace pertama di teks ini yang dipakai.",
            },
            profile: {
              allOf: [{ $ref: "#/components/schemas/UserProfile" }],
              nullable: true,
            },
            question: {
              type: "string",
              nullable: true,
              description: "Pertanyaan spesifik pengguna atau jawaban atas klarifikasi",
            },
            image_base64: {
              type: "string",
              nullable: true,
              description: "Foto perangkat/label/size-chart dalam format base64 atau data URL",
            },
            compare_with: {
              allOf: [{ $ref: "#/components/schemas/PreviewRequest" }],
              nullable: true,
              description:
                "Produk kedua untuk dibandingkan dengan produk pertama. Hanya dipakai di pesan pertama; pesan lanjutan cukup `session_id` + `question`.",
            },
            conversation: {
              type: "array",
              items: { $ref: "#/components/schemas/ConversationMessage" },
              description:
                "Opsional untuk klien stateless lama (tidak perlu dikirim jika memakai `session_id` karena riwayat tersimpan di server).",
            },
          },
        },
        ProductPreview: {
          type: "object",
          required: ["title", "marketplace"],
          properties: {
            title: { type: "string", example: "Charger GaN 65W 3 Port Fast Charging, Putih" },
            price_idr: { type: "integer", nullable: true, example: 189000 },
            marketplace: { type: "string", example: "Manual Input" },
            rating: { type: "number", nullable: true, example: null },
            review_count: { type: "integer", nullable: true, example: null },
            url: {
              type: "string",
              nullable: true,
              example: null,
            },
            image_url: {
              type: "string",
              nullable: true,
              description: "URL gambar terverifikasi dari halaman listing marketplace (atau `null` jika tidak tersedia).",
              example: null,
            },
            shop: { type: "string", nullable: true, example: "URBAN GEEKS" },
            rating_count: {
              type: "integer",
              nullable: true,
              description: "Jumlah orang yang memberi bintang, bukan jumlah ulasan tertulis.",
              example: 583,
            },
            variant: {
              type: "string",
              nullable: true,
              description: "Varian yang harganya ada di `price_idr`.",
              example: "DSP",
            },
            price_min_idr: {
              type: "integer",
              nullable: true,
              description: "Harga termurah; hanya ada jika harga tergantung varian.",
              example: 449000,
            },
            price_max_idr: { type: "integer", nullable: true, example: 565000 },
            variants: {
              type: "array",
              description: "Shopee tidak menampilkan harga, jadi `price_idr` varian Shopee selalu `null`.",
              items: {
                type: "object",
                properties: {
                  name: { type: "string", example: "NON DSP" },
                  price_idr: { type: "integer", nullable: true, example: 449000 },
                },
              },
            },
          },
        },
        PreviewRequest: {
          type: "object",
          description: "Minimal satu dari `url` atau `raw_text`.",
          properties: {
            url: { type: "string", nullable: true, example: "https://id.shp.ee/fFseuwPn" },
            raw_text: {
              type: "string",
              nullable: true,
              description: "Seluruh teks Share. Link di dalamnya ditemukan sendiri.",
            },
          },
        },
        PreviewResponse: {
          description: "Sama dengan ProductPreview, ditambah status halamannya.",
          allOf: [
            { $ref: "#/components/schemas/ProductPreview" },
            {
              type: "object",
              required: ["name_found", "page_status"],
              properties: {
                title: { type: "string", nullable: true, description: "`null` jika `name_found` false." },
                name_found: { type: "boolean", example: true },
                page_status: {
                  type: "string",
                  enum: ["read", "unreadable", "gone", "no_link"],
                  description:
                    "`read`: halaman terbaca. `unreadable`: halaman tidak terbaca, nama mungkin tetap ada dari link. `gone`: toko menjawab produknya tidak ada. `no_link`: tidak ada link di teks.",
                  example: "read",
                },
              },
            },
          ],
        },
        AlternativeProduct: {
          type: "object",
          required: ["title", "reason", "marketplace"],
          properties: {
            title: { type: "string", example: "Baseus GaN5 Pro 65W Fast Charger 3-Port" },
            price_idr: { type: "integer", nullable: true, example: 229000 },
            reason: {
              type: "string",
              example: "Halaman produk resmi di Tokopedia dengan harga di bawah budget Rp350.000.",
            },
            url: {
              type: "string",
              nullable: true,
              example: "https://www.tokopedia.com/baseusofficial/baseus-gan5-pro-65w-fast-charger",
            },
            marketplace: { type: "string", example: "Tokopedia" },
            image_url: {
              type: "string",
              nullable: true,
              description: "URL gambar produk dari listing marketplace (atau `null` jika tidak ditemukan).",
              example: null,
            },
          },
        },
        AnalyzeResponse: {
          type: "object",
          required: [
            "session_id",
            "status",
            "is_follow_up",
            "verdict",
            "headline",
            "summary",
            "reasons",
            "evidence",
            "product",
            "alternatives",
            "reviews_checked",
            "analysis_mode",
          ],
          properties: {
            session_id: {
              type: "string",
              nullable: true,
              description: "Simpan nilai ini per chat di klien Android; bernilai `null` hanya jika database sedang down.",
              example: "ses_abc123...",
            },
            status: {
              type: "string",
              enum: ["complete", "needs_clarification"],
              example: "complete",
            },
            is_follow_up: {
              type: "boolean",
              description: "`true` jika respons adalah jawaban pertanyaan lanjutan dari konteks sesi tersimpan.",
              example: false,
            },
            answer: {
              type: "string",
              nullable: true,
              description:
                "Teks jawaban percakapan langsung saat `is_follow_up: true` (juga disalin ke `summary` untuk kompatibilitas klien lama); `null` pada analisis awal.",
              example: null,
            },
            clarification_question: {
              type: "string",
              nullable: true,
              description:
                "Pertanyaan yang ditulis model khusus untuk produk ini saat `status: needs_clarification`. Hanya muncul jika jawabannya bisa mengubah hasil, dan tidak diulang setelah pengguna menjawab.",
              example: null,
            },
            missing_fields: {
              type: "array",
              items: { type: "string" },
              description:
                "Nama singkat (snake_case) informasi yang ditanyakan. Nilainya bebas dan berbeda per produk; jangan mengandalkan daftar tetap.",
              example: [],
            },
            verdict: {
              type: "string",
              enum: ["green", "yellow", "red"],
              example: "yellow",
            },
            verdict_label: {
              type: "string",
              nullable: true,
              description: "Ringkasan verdict 2-4 kata untuk label; `null` jika tidak ada (pakai label bawaan klien).",
              example: "Tergantung laptopmu",
            },
            verdict_changed: {
              type: "boolean",
              description: "`true` jika jawaban lanjutan ini mengubah `verdict`/`headline`, misalnya karena budget atau perangkat pengguna berubah.",
              example: false,
            },
            headline: {
              type: "string",
              example: "Cocok secara teknis, tetapi daya terbagi saat cas laptop + HP bareng.",
            },
            summary: { type: "string" },
            reasons: { type: "array", items: { type: "string" }, description: "Boleh kosong." },
            evidence: { type: "array", items: { type: "string" }, description: "Boleh kosong." },
            product: { $ref: "#/components/schemas/ProductPreview" },
            compared_product: {
              allOf: [{ $ref: "#/components/schemas/ProductPreview" }],
              nullable: true,
              description: "Produk dari `compare_with`; `null` jika tidak ada atau tidak terbaca.",
            },
            alternatives: {
              type: "array",
              items: { $ref: "#/components/schemas/AlternativeProduct" },
              description: "Produk yang direkomendasikan di jawaban ini; kosong jika tidak ada yang tepat.",
            },
            suggestions: {
              type: "array",
              maxItems: 3,
              items: { type: "string" },
              description: "Saran pertanyaan lanjutan yang ditulis model untuk produk dan jawaban ini. Boleh kosong.",
              example: ["Bisa buat dua perangkat bareng?"],
            },
            reviews_checked: {
              type: "boolean",
              description: "`true` hanya jika teks ulasan pembeli benar-benar tersedia dan dibaca; `false` jika tidak.",
              example: false,
            },
            analysis_mode: {
              type: "string",
              enum: ["live", "mock"],
              example: "live",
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
            "apify_configured",
            "brightdata_configured",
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
            apify_configured: { type: "boolean", example: true },
            brightdata_configured: { type: "boolean", example: false },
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
            error: { type: "string", example: "Session not found or expired. Please start a new analysis." },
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
                  path: { type: "string", example: "url" },
                  message: {
                    type: "string",
                    example: "At least one of 'url', 'raw_text', or 'image_base64' must be provided.",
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
      "/api/v1/analyze": {
        post: {
          tags: ["Analysis"],
          summary: "Analisis kecocokan produk & lanjutan sesi (JSON sinkron)",
          description:
            "Memulai sesi baru (tanpa `session_id`) atau melanjutkan sesi tersimpan di PostgreSQL (`session_id` + `question`). Pada sesi yang sudah `complete`, pertanyaan lanjutan dijawab dari konteks tersimpan atau dengan riset tambahan (maks 4 langkah, sekitar 25 detik) tanpa mengubah `product`.",
          security: [{ ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AnalyzeRequest" },
                examples: {
                  tokopedia_poco_vs_iphone11: {
                    summary: "Tokopedia POCO X8 Pro vs iPhone 11",
                    value: {
                      url: "https://tk.tokopedia.com/ZSGKopVuJ/",
                      profile: {
                        devices: ["iPhone 11"],
                      },
                      question: "Bandingkan produk ini sama iPhone 11, cocok atau worth it nggak?",
                    },
                  },
                  clarification_raw_text: {
                    summary: "Trigger klarifikasi (raw_text charger tanpa perangkat)",
                    value: {
                      raw_text:
                        "Charger GaN 65W 3 Port Fast Charging, Putih Rp189.000. 2x USB-C, 1x USB-A. 65W saat 1 port, 45W saat 2 port atau lebih. PD 3.0, QC 4+",
                      question: "Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu.",
                    },
                  },
                  session_followup: {
                    summary: "Lanjutan sesi (menjawab klarifikasi atau follow-up)",
                    value: {
                      session_id: "ses_replace_with_returned_session_id",
                      question: "Garansinya gimana?",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Hasil analisis, pertanyaan klarifikasi, atau jawaban lanjutan",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/AnalyzeResponse" },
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
            "404": {
              description: "`session_id` tidak ditemukan atau sudah kedaluwarsa (>7 hari tidak dipakai)",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "422": {
              description: "Validasi payload gagal",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ValidationErrorResponse" },
                },
              },
            },
            "429": {
              description: "Melebihi batas rate limit per-IP",
              headers: {
                "Retry-After": {
                  schema: { type: "integer" },
                  description: "Detik tunggu sebelum mencoba ulang",
                },
              },
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "503": {
              description: "Penyimpanan sesi PostgreSQL sedang tidak tersedia saat melanjutkan `session_id`",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/v1/analyze/stream": {
        post: {
          tags: ["Analysis"],
          summary: "Analisis kecocokan produk & lanjutan sesi dengan SSE live progress",
          description:
            "Mendukung `session_id` yang sama dengan `POST /api/v1/analyze`. Mengembalikan HTTP 404/503 sebelum membuka stream jika `session_id` tidak ditemukan/expired atau database down; jika valid, mengirim event `progress` diikuti event akhir `clarification` atau `result`.",
          security: [{ ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AnalyzeRequest" },
                examples: {
                  tokopedia_poco_stream: {
                    summary: "Stream analisis POCO X8 Pro vs iPhone 11",
                    value: {
                      url: "https://tk.tokopedia.com/ZSGKopVuJ/",
                      profile: {
                        devices: ["iPhone 11"],
                      },
                      question: "Bandingkan produk ini sama iPhone 11, cocok atau worth it nggak?",
                    },
                  },
                  session_followup_stream: {
                    summary: "Stream follow-up sesi",
                    value: {
                      session_id: "ses_replace_with_returned_session_id",
                      question: "Ada yang lebih murah?",
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Stream SSE (`progress`, lalu `clarification` atau `result`)",
              content: {
                "text/event-stream": {
                  schema: { type: "string" },
                  example:
                    'event: progress\ndata: {"step":"follow_up","message":"Menjawab pertanyaan lanjutan dari konteks produk tersimpan..."}\nid: 1\n\nevent: result\ndata: {"session_id":"ses_...","status":"complete","is_follow_up":true,"answer":"...","analysis_mode":"live"}\nid: 2\n\n',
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
            "404": {
              description: "`session_id` tidak ditemukan atau sudah kedaluwarsa",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "422": {
              description: "Validasi payload gagal",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ValidationErrorResponse" },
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
            "503": {
              description: "Penyimpanan sesi PostgreSQL sedang tidak tersedia",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/v1/preview": {
        post: {
          tags: ["Analysis"],
          summary: "Lihat produk dari link atau teks Share, sebelum bertanya",
          description:
            "Membuka halaman produknya dan mengembalikan nama, foto, harga, dan toko untuk kartu produk. Tidak memanggil model. Halaman yang sama dipakai lagi oleh `/api/v1/analyze`.",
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
