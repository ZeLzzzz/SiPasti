# SiPasti Backend (TypeScript · Hono + Vercel AI SDK)

Modular TypeScript backend for the SiPasti Android app powered by **Hono** and **Vercel AI SDK (`ai`)**. Runs in deterministic mock mode out of the box and upgrades seamlessly to live Bright Data scraping + Gemini/OpenAI tool-calling agent analysis when API keys are set in `.env`.

## Structure

```text
backend/
├── src/
│   ├── config.ts                    # Zod-validated environment configuration
│   ├── schemas.ts                   # Zod schemas matching the Android JSON contract
│   ├── middleware/
│   │   └── security.ts              # Constant-time X-API-Key auth + per-IP rate limiting
│   ├── services/
│   │   └── webData.ts               # Tavily (Extract + Search) + Apify + optional Bright Data + mock fallback
│   ├── agent/
│   │   └── compatibilityAgent.ts    # Vercel AI SDK structured tool-calling agent + mock analyzer
│   ├── app.ts                       # Hono app, CORS, REST & SSE endpoints
│   └── index.ts                     # @hono/node-server entrypoint
├── tests/
│   └── api.test.ts                  # Vitest API suite
├── .env.example
├── package.json
└── tsconfig.json
```

## Setup & Commands

```bash
cd /home/ubuntu/Projects/SiPasti/backend
npm install
cp .env.example .env

npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # tsc -> dist/
npm start           # node dist/index.js
```

## Environment Variables (`.env`)

```env
PORT=8000
SIPASTI_API_KEY=
RATE_LIMIT_WINDOW_MS=60000
RATE_LIMIT_MAX_REQUESTS=15
TAVILY_API_KEY=
APIFY_API_TOKEN=
BRIGHTDATA_API_KEY=
BRIGHTDATA_ZONE=web_unlocker1
LLM_PROVIDER=gemini
GEMINI_API_KEY=
OPENAI_API_KEY=
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_MODEL=nvidia/nemotron-3.5-lightning:free
ARNICT_API_KEY=
ARNICT_BASE_URL=https://api.arnict.com/v1
ARNICT_MODEL=deepseek/deepseek-v4.1-flash-1214-abliterated
VISION_PROVIDER=
VISION_MODEL=
SIPASTI_ALLOW_MOCK_FALLBACK=true
```

- **Web scraping & search (live data):**
  - `TAVILY_API_KEY` (primary): enables Tavily Extract (`POST /extract`) + fast Tavily Search (`POST /search`) enrichment for blocked marketplace URLs, real specs/reviews lookup (`searchSpecs`), and real Indonesian marketplace alternatives (`searchAlternatives`).
  - `APIFY_API_TOKEN` (secondary/optional): enables Apify sync scrape fallback when Tavily is unavailable or returns empty content.
  - `BRIGHTDATA_API_KEY` (optional): kept for backward compatibility if configured.
- **LLM & Vision providers:** Switch providers with a single `LLM_PROVIDER` line (`gemini`, `openai`, `openrouter`, or `arnict`) while keeping all API keys in `.env`:
  - `LLM_PROVIDER=gemini` with `GEMINI_API_KEY`
  - `LLM_PROVIDER=openai` with `OPENAI_API_KEY`
  - `LLM_PROVIDER=openrouter` with `OPENROUTER_API_KEY` (defaults to `nvidia/nemotron-3.5-lightning:free`, vision defaults to `google/gemini-2.5-flash`)
  - `LLM_PROVIDER=arnict` with `ARNICT_API_KEY` (defaults to `https://api.arnict.com/v1` and `deepseek/deepseek-v4.1-flash-1214-abliterated`, which natively supports multimodal image input)
  - Optional `VISION_PROVIDER` and `VISION_MODEL` override the vision model used for `/api/v1/identify-device` and `image_base64` in `/api/v1/analyze`.
- **Multi-turn clarification:** Pass `conversation: [{ role: "user" | "assistant", content: "..." }]` to `/api/v1/analyze` or `/api/v1/analyze/stream`. When essential user context is missing (e.g. device model for chargers, height/weight for apparel, vehicle model/year for automotive parts), the API returns `status: "needs_clarification"`, `clarification_question`, and `missing_fields` (emitted as SSE `event: clarification` on `/api/v1/analyze/stream`).
- **Security & Rate Limiting (`/api/v1/*`):**
  - `SIPASTI_API_KEY`: when non-empty, all `/api/v1/*` endpoints require header `X-API-Key: <key>` (verified via `crypto.timingSafeEqual`). `GET /health` and `OPTIONS` preflight remain open.
  - `RATE_LIMIT_WINDOW_MS` (default `60000`) and `RATE_LIMIT_MAX_REQUESTS` (default `15`): per-IP fixed-window rate limiter reading `CF-Connecting-IP` → first `X-Forwarded-For` → `"unknown"`, setting `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After` on HTTP `429`.
- `GET /health` reports `ok`, `api_key_required`, `rate_limit_max_requests`, `tavily_configured`, `apify_configured`, `brightdata_configured`, `llm_configured`, `llm_provider`, `llm_model`, `vision_model`, and `analysis_mode` (never API keys).
- Keep `SIPASTI_ALLOW_MOCK_FALLBACK=true` for resilient fallback if an upstream call fails, or set `false` for strict live mode.

## Systemd User Service

```bash
systemctl --user status sipasti-backend.service
systemctl --user restart sipasti-backend.service
journalctl --user -u sipasti-backend.service -f
```

## Example `curl` Requests

### 1. Health check

```bash
curl -s http://127.0.0.1:8000/health
```

### 2. Analyze a product (`POST /api/v1/analyze`)

```bash
curl -s -X POST http://127.0.0.1:8000/api/v1/analyze \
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
curl -N -s -X POST http://127.0.0.1:8000/api/v1/analyze/stream \
  -H "Content-Type: application/json" \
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
curl -s -X POST http://127.0.0.1:8000/api/v1/identify-device \
  -F "file=@/path/to/macbook.jpg"
```
