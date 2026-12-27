# SiPasti Backend (TypeScript · Hono + Vercel AI SDK)

Backend for the SiPasti Android app: it reads a marketplace product, checks it against what the user owns, and answers follow-up questions. Without any API key it runs in mock mode with canned data; with an LLM key and a Tavily key it gives real answers.

- [`docs/android.md`](docs/android.md): how to use this API from the Android app (Indonesian).
- [`docs/hasil-demo.md`](docs/hasil-demo.md): what to expect, real answers from our demo runs (Indonesian).

## Structure

```text
backend/
├── migrations/
│   ├── 001_create_sessions.sql      # PostgreSQL session & message tables (7-day TTL)
│   └── 002_search_cache.sql         # Search result cache & monthly usage count
├── docs/                            # Android guide and demo results
├── src/
│   ├── config.ts                    # Zod-validated environment configuration
│   ├── schemas.ts                   # Zod schemas matching the Android JSON contract
│   ├── db/
│   │   ├── migrate.ts               # Plain SQL migration runner (auto on boot + npm run migrate)
│   │   ├── searchCache.ts           # Search cache and usage count; search works without it
│   │   └── sessionStore.ts          # PostgreSQL session store with row locks & TTL cleanup
│   ├── middleware/
│   │   └── security.ts              # Constant-time X-API-Key auth + per-IP rate limiting
│   ├── services/
│   │   ├── tavily.ts                # Tavily calls: cache, credit log, quota pause
│   │   ├── shopPage.ts              # Reads Shopee and Tokopedia product pages directly
│   │   └── webData.ts               # Tavily + Apify + strict PDP alternative & product locking helpers
│   ├── agent/
│   │   ├── compatibilityAgent.ts    # First analysis, locked product, and session flow
│   │   ├── followUp.ts              # Follow-up turn: answer directly or research, new facts, new verdict
│   │   ├── research.ts              # Shared tools (search_web, search_alternatives, read_product) & answer style
│   │   ├── understanding.ts         # First model call: product, intent, compared products, clarification
│   │   └── modelOutput.ts           # JSON extraction from model text
│   ├── app.ts                       # Hono app, CORS, Swagger UI (/docs), OpenAPI (/openapi.json), REST & SSE
│   ├── openapi.ts                   # OpenAPI 3.0.3 specification & Swagger UI HTML
│   └── index.ts                     # @hono/node-server entrypoint
├── tests/
│   ├── api.test.ts                  # Vitest API & guardrail unit tests
│   ├── followUp.test.ts             # Follow-up behaviour with a stubbed model and web (also sipasti_test)
│   ├── searchCache.test.ts          # Cache, credit count and quota pause (sipasti_test)
│   ├── understanding.test.ts        # Clarification and first analysis with a stubbed model
│   ├── shopPage.test.ts             # Shop pages, preview and two products, with recorded pages in fixtures/
│   └── sessions.test.ts             # PostgreSQL session integration tests (runs against sipasti_test)
├── .env.example
├── package.json
└── tsconfig.json
```

## Run it locally

Needs Node.js 22 or newer. PostgreSQL and API keys are optional.

```bash
git clone -b feat/backend https://github.com/ZeLzzzz/SiPasti.git
cd SiPasti/backend
npm ci
cp .env.example .env
npm run dev         # http://localhost:8000/docs, restarts on changes
```

This already works as copied: mock mode, no database, no key needed for requests. In another terminal:

```bash
curl -s http://localhost:8000/health
npm run typecheck   # tsc --noEmit
npm test            # vitest; database tests are skipped without DATABASE_URL
npm run build       # tsc -> dist/
npm start           # runs dist/index.js
```

To let a phone on the same Wi-Fi reach it, use your computer's own IP address instead of `localhost`. Android blocks plain `http://` by default, so for the app the hosted API is easier: see [`docs/android.md`](docs/android.md).

### Database (optional)

Without `DATABASE_URL` every first analysis works, but `session_id` is `null`, follow-ups return 503, and searches are not cached. To start PostgreSQL locally with Docker:

```bash
docker run -d --name sipasti-db -e POSTGRES_PASSWORD=localonly -p 5432:5432 postgres:16
docker exec sipasti-db createdb -U postgres sipasti_dev    # wait a few seconds after docker run
docker exec sipasti-db createdb -U postgres sipasti_test   # only for npm test
```

Then in `.env`:

```env
DATABASE_URL=postgresql://postgres:localonly@localhost:5432/sipasti_dev
```

The tables are created when the server starts; `npm run migrate` does the same without starting it. `npm test` replaces the database name with `sipasti_test` and empties the tables there, so it never touches your own data.

## Environment Variables (`.env`)

Nothing is required to start. What to fill in for what:

| Goal | Variables |
|---|---|
| Real answers | `LLM_PROVIDER` and the key of that provider |
| Real product pages, specs and alternatives | `TAVILY_API_KEY` |
| Follow-up chat and search cache | `DATABASE_URL` |
| Protect a server others can reach | `SIPASTI_API_KEY` (clients send it as `X-API-Key`) |
| Everything else | Optional; the defaults in `.env.example` are fine |

Never commit `.env`; it is in `.gitignore`.

- **Web scraping & search (live data):**
  - `TAVILY_API_KEY` (primary): enables Tavily Extract (`POST /extract`) + fast Tavily Search (`POST /search`) enrichment for blocked marketplace URLs, real specs/reviews lookup (`searchSpecs`), and real Indonesian marketplace alternatives (`searchAlternatives`).
    Every search costs 1 Tavily credit and every 5 pages read cost 1. One message makes at most 6 searches, including the automatic ones for a comparison.
    Successful results are cached in PostgreSQL for all sessions: 7 days for specification searches, 6 hours for marketplace searches and product pages. Without the database, searching works uncached.
    A first question that is asked again word for word about the same product, profile and conversation reuses the stored findings for 6 hours; only the answer is written anew.
    The log shows `Message credits=...` per message, and `GET /health` shows this month's own count in `search_usage`. When the plan limit is reached (HTTP 432 or 433) the service stops calling Tavily for 30 minutes (`search_paused: true`); it keeps answering, still uses cached results, and says in one sentence that live search is unavailable.
  - `APIFY_API_TOKEN` (secondary/optional): enables Apify sync scrape fallback when Tavily is unavailable or returns empty content.
  - `BRIGHTDATA_API_KEY` (optional): kept for backward compatibility if configured.
  - **Product pages** need no key and no credits: Shopee and Tokopedia pages are read directly with one ordinary request (6 s limit, cached 6 hours, 10 minutes' pause after a refusal). Tavily is the fallback, except for Shopee, which it cannot read. Shopee pages hold no price. Blibli refuses direct requests.
- **Preview and comparing:** `POST /api/v1/preview` with `url` or `raw_text` returns the product for a card (name, photo, price or price range, shop) without a model call; `/api/v1/analyze` reuses that page. `compare_with: { url, raw_text }` in the first message attaches a second product, returned as `compared_product`. `product` stays the locked one.
- **LLM & Vision providers:** Switch providers with a single `LLM_PROVIDER` line (`gemini`, `openai`, `openrouter`, or `arnict`) while keeping all API keys in `.env`:
  - `LLM_PROVIDER=gemini` with `GEMINI_API_KEY`
  - `LLM_PROVIDER=openai` with `OPENAI_API_KEY`
  - `LLM_PROVIDER=openrouter` with `OPENROUTER_API_KEY` (defaults to `nvidia/nemotron-3.5-lightning:free`, vision defaults to `google/gemini-2.5-flash`)
  - `LLM_PROVIDER=arnict` with `ARNICT_API_KEY` (defaults to `https://api.arnict.com/v1` and `deepseek/deepseek-v4.1-flash-1214-abliterated`, which natively supports multimodal image input)
  - Optional `VISION_PROVIDER` and `VISION_MODEL` override the vision model used for `/api/v1/identify-device` and `image_base64` in `/api/v1/analyze`.
- **Multi-turn clarification:** Pass `conversation: [{ role: "user" | "assistant", content: "..." }]` to `/api/v1/analyze` or `/api/v1/analyze/stream`. Each analysis starts with one short model call that reads the product, question, profile, conversation and photo, and decides what the user wants and which other products they are comparing with. If one missing fact about the user could change the verdict, the API returns `status: "needs_clarification"`, a `clarification_question` written for that product, and `missing_fields` (emitted as SSE `event: clarification` on `/api/v1/analyze/stream`). `missing_fields` values are free-form, so clients must not rely on a fixed list.
  - Comparisons ("mending A atau B") are never held up by a question. A likely misspelled product name is matched to the closest real one and reported as a guess.
  - The user is asked at most once per product. The product is named by its page, then by the link, and only then by the user's text or photo, when the model judges that these really name it. Only when nothing does, the API asks for the name (`missing_fields: ["product_name_or_screenshot"]`), again if the reply has no name either.
  - `raw_text` can be the whole text of a marketplace share: without `url`, the first marketplace link in it is used. A price in that text is kept next to the page's own price, because it can include a personal discount.
  - Expired photo links are never returned: signed Tokopedia links are swapped for the public copy of the same photo, or `image_url` is `null`.
  - If this call fails or returns invalid output, the analysis continues without a clarification. Mock mode (no LLM key) never asks.
- **PostgreSQL Chat Sessions & Android Client Contract:**
  - Every initial `POST /api/v1/analyze` (or `/api/v1/analyze/stream`) returns `session_id` (both when `status: "needs_clarification"` and `status: "complete"`). Sessions persist the locked product, specs, research notes, verdict, alternatives, profile, and messages in PostgreSQL and expire 7 days after last use.
  - **What Android stores per chat:** `session_id` (String).
  - **What Android sends on clarification reply or follow-up:**
    ```json
    { "session_id": "ses_...", "question": "Garansinya gimana?" }
    ```
    (plus optional `image_base64` or updated `profile` — no need to resend `url`, `raw_text`, or `conversation` history).
  - **What Android reads on follow-up:** `is_follow_up: true`, `answer` (conversational Indonesian text; also mirrored into `summary`), the identical locked `product`, `alternatives` recommended in this answer (often empty; only real Indonesian PDP URLs with known price within the current budget and `image_url: string | null`), and `reviews_checked: boolean`.
  - **Follow-ups can research:** the model answers from the stored context (about 2-4 s) or searches first (at most 4 tool steps, 6 searches and 25 s). What it finds is stored in the session with its query or URL. Over SSE each search is a `progress` event whose `message` says what is being looked up.
  - **New facts change the session:** a new budget, device, size or purpose mentioned by the user is saved and used from then on. If it changes the conclusion, the response has `verdict_changed: true` with the new `verdict`, `verdict_label` and `headline`, and `answer` says what changed.
  - **Another product in the chat:** a link or product name is compared with the locked product by default. When the user clearly asks to check the other product instead, a new session is opened: the response has a different `session_id` and `is_follow_up: false`, so clients must store the returned `session_id` every time. Omitting `session_id` always starts a new session. In mock mode (no LLM key) a different `url` always starts a new session.
  - **`suggestions`:** up to 3 short follow-up questions written for this product and answer, to show as quick replies. `reasons`, `evidence` and `suggestions` may be empty.
  - **Error handling:** `404` (`code: "SESSION_NOT_FOUND"`) means the session is unknown or expired -> prompt/start a fresh analysis; `503` (`code: "DATABASE_UNAVAILABLE"`) means PostgreSQL is temporarily down for follow-ups (new analyses without `session_id` still work with `session_id: null`).
- **Interactive API Docs:**
  - `GET /docs` (and `GET /` → `302 /docs`): Swagger UI with `persistAuthorization` and `Try it out` enabled (click **Authorize** and enter `X-API-Key` to test `/api/v1/*`).
  - `GET /openapi.json`: OpenAPI 3.0.3 JSON specification.
- **Security & Rate Limiting (`/api/v1/*`):**
  - `SIPASTI_API_KEY`: when non-empty, all `/api/v1/*` endpoints require header `X-API-Key: <key>` (verified via `crypto.timingSafeEqual`). `GET /health` and `OPTIONS` preflight remain open.
  - `RATE_LIMIT_WINDOW_MS` (default `60000`) and `RATE_LIMIT_MAX_REQUESTS` (default `15`): per-IP fixed-window rate limiter reading `CF-Connecting-IP` → first `X-Forwarded-For` → `"unknown"`, setting `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After` on HTTP `429`.
- `GET /health` reports `ok`, `database_configured`, `database_ok`, `api_key_required`, `rate_limit_max_requests`, `tavily_configured`, `apify_configured`, `brightdata_configured`, `llm_configured`, `llm_provider`, `llm_model`, `vision_model`, `analysis_mode`, `search_usage` (`null` without a database) and `search_paused` (never API keys, `DATABASE_URL` or search queries).
- Keep `SIPASTI_ALLOW_MOCK_FALLBACK=true` for resilient fallback if an upstream call fails, or set `false` for strict live mode. With an LLM key set, the fallback never uses canned product data: it returns a yellow "belum bisa dipastikan" verdict with only the known facts (`analysis_mode: "mock"`).

## Example `curl` Requests

### 1. Health check

```bash
curl -s http://localhost:8000/health
```

### 2. Analyze a product (`POST /api/v1/analyze`)

```bash
curl -s -X POST http://localhost:8000/api/v1/analyze \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -d '{
    "url": "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
    "profile": {
      "height_cm": 172,
      "weight_kg": 68,
      "budget_idr": 350000,
      "devices": ["MacBook Pro 14 M3", "iPhone 15 Pro"],
      "notes": "Sering kerja di kafe"
    },
    "question": "Aman buat cas laptop sama HP barengan?"
  }'
```

### 3. Stream live progress & final result (`POST /api/v1/analyze/stream`, SSE)

```bash
curl -N -s -X POST http://localhost:8000/api/v1/analyze/stream \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -d '{
    "url": "https://shopee.co.id/UGREEN-Nexode-65W-GaN-3-Port-Charger-i.12345.67890",
    "profile": {
      "budget_idr": 350000,
      "devices": ["MacBook Pro 14 M3", "iPhone 15 Pro"]
    }
  }'
```

### 4. Identify a device from a photo (`POST /api/v1/identify-device`)

```bash
curl -s -X POST http://localhost:8000/api/v1/identify-device \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -F "file=@/path/to/macbook.jpg"
```
