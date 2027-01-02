# SiPasti Backend (TypeScript · Hono + Vercel AI SDK)

One assistant that helps Indonesian shoppers decide before checkout. Every message, the first one and all later ones, goes through the same loop: the model gets the conversation and a few tools, decides itself what to open, read or look up, and answers in its own words.

- [`docs/android.md`](docs/android.md): how to use this API from the Android app (Indonesian).
- [`docs/hasil-demo.md`](docs/hasil-demo.md): what to expect, real answers with their mistakes (Indonesian).

## Structure

```text
backend/
├── docs/                            # Android guide and demo results
├── migrations/                      # Plain SQL, applied on boot and by `npm run migrate`
├── src/
│   ├── agent/
│   │   ├── chat.ts                  # The loop: prompt, limits, history, cards
│   │   ├── tools.ts                 # The tools, and the live steps the user sees
│   │   ├── prices.ts                # Differences for the model, and the check of the answer
│   │   ├── answerText.ts            # Splits the streamed text into the answer and the lines for the app
│   │   ├── models.ts                # Text and vision model per provider
│   │   ├── vision.ts                # Photos in the chat, and /identify-device
│   │   └── modelOutput.ts           # JSON extraction from model text (vision)
│   ├── services/
│   │   ├── publicFetch.ts           # Requests to public addresses only
│   │   ├── pages.ts                 # Opens any page as text; previews
│   │   ├── shopPage.ts              # Shopee and Tokopedia products, Tokopedia reviews and search lists
│   │   ├── priceWatch.ts            # Direct price watch checks and 1-minute scheduler
│   │   ├── links.ts                 # Finding and cleaning links
│   │   └── tavily.ts                # Web search, page fallback, cache and quota
│   ├── db/                          # Chats, feedback, price watches, daily limits, search cache, migrations
│   ├── middleware/security.ts       # X-API-Key and per-IP rate limit
│   ├── app.ts                       # Routes, SSE, Swagger UI (/docs)
│   ├── config.ts · schemas.ts · openapi.ts · index.ts
└── tests/                           # Vitest; database tests run on sipasti_test
```

## Run it locally

Needs Node.js 22 or newer. PostgreSQL and API keys are optional.

```bash
git clone https://github.com/ZeLzzzz/SiPasti.git
cd SiPasti/backend
npm ci
cp .env.example .env
npm run dev         # http://localhost:8000/docs, restarts on changes
```

The server starts as copied, without a database or keys. `/health`, `/docs` and product previews work; the chat answers 503 `LLM_UNAVAILABLE` until a language model is set below. In another terminal:

```bash
curl -s http://localhost:8000/health
npm run typecheck   # tsc --noEmit
npm test            # vitest; database tests are skipped without DATABASE_URL
npm run feedback    # what users sent with the thumbs and the feedback form (needs DATABASE_URL)
npm run build       # tsc -> dist/
npm start           # runs dist/index.js
```

To let a phone on the same Wi-Fi reach it, use your computer's own IP address instead of `localhost`. Android blocks plain `http://` by default, so for the app the hosted API is easier: see [`docs/android.md`](docs/android.md).

### Database (optional)

Without `DATABASE_URL` every chat can be started, but not continued (`session_id` is `null`), and pages and searches are not cached. To start PostgreSQL locally with Docker:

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
| The chat | `LLM_PROVIDER` and the key of that provider |
| Web search (shop pages work without it) | `TAVILY_API_KEY` |
| Continuing a chat, and the cache | `DATABASE_URL` |
| Protect a server others can reach | `SIPASTI_API_KEY` (clients send it as `X-API-Key`) |
| Everything else | Optional; the defaults in `.env.example` are fine |

Never commit `.env`; it is in `.gitignore`.

- **`TAVILY_API_KEY`:** web search. A search costs 1 credit; reading 5 pages costs 1, and pages are only read this way when a site refuses an ordinary request. One message makes at most 6 searches. Results are cached in PostgreSQL for all chats: 7 days for web searches, 6 hours for anything with prices. When the plan limit is reached (HTTP 432 or 433) Tavily is left alone for 30 minutes (`search_paused: true` in `/health`) and the model is told that it cannot search. Without the key everything else still works.
- **LLM & Vision providers:** Switch providers with a single `LLM_PROVIDER` line (`gemini`, `openai`, `openrouter`, or `arnict`) while keeping all API keys in `.env`:
  - `LLM_PROVIDER=gemini` with `GEMINI_API_KEY`
  - `LLM_PROVIDER=openai` with `OPENAI_API_KEY`
  - `LLM_PROVIDER=openrouter` with `OPENROUTER_API_KEY` (defaults to `nvidia/nemotron-3.5-lightning:free`, vision defaults to `google/gemini-2.5-flash`)
  - `LLM_PROVIDER=arnict` with `ARNICT_API_KEY` (defaults to `https://api.arnict.com/v1` and `deepseek/deepseek-v4.1-flash-1214-abliterated`, which natively supports multimodal image input)
  - Optional `VISION_PROVIDER` and `VISION_MODEL` override the vision model used for `/api/v1/identify-device` and photos in the chat.
- **Interactive API Docs:**
  - `GET /docs` (and `GET /` → `302 /docs`): Swagger UI with `persistAuthorization` and `Try it out` enabled (click **Authorize** and enter `X-API-Key` to test `/api/v1/*`).
  - `GET /openapi.json`: OpenAPI 3.0.3 JSON specification.
- **Security & Rate Limiting (`/api/v1/*`):**
  - `SIPASTI_API_KEY`: when non-empty, all `/api/v1/*` endpoints require header `X-API-Key: <key>` (verified via `crypto.timingSafeEqual`). `GET /health` and `OPTIONS` preflight remain open.
  - `POST /api/v1/feedback` and `/api/v1/watches/*` each have their own limit, 60 per window and IP, so thumbs and watch polling do not use up questions.
  - `RATE_LIMIT_WINDOW_MS` (default `60000`) and `RATE_LIMIT_MAX_REQUESTS` (default `15`): per-IP fixed-window rate limiter reading `CF-Connecting-IP` → first `X-Forwarded-For` → `"unknown"`, setting `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After` on HTTP `429`.
  - `DAILY_LIMIT_TOTAL` (default `300`) and `DAILY_LIMIT_PER_NETWORK` (default `40`): daily question limits per `Asia/Jakarta` calendar day for model-backed endpoints (`/api/v1/chat`, `/api/v1/chat/stream`, `/api/v1/identify-device`), counted atomically in PostgreSQL by IPv4 address or IPv6 `/64` prefix stored as a day+network HMAC keyed on `DATABASE_URL`. Refusals return HTTP `429` with `code: "DAILY_LIMIT"` and `Retry-After` until 00:00 WIB; `/preview`, `/watches/*`, and `/feedback` are never counted. Disabled when `DATABASE_URL` is unset, and rows from earlier days are removed by periodic cleanup.
- `GET /health` reports the database, model, search configuration, this month's search usage, and today's `daily_questions` usage (`null` without a database), never keys, `DATABASE_URL` or queries.
- `SIPASTI_ALLOW_MOCK_FALLBACK` only concerns `/api/v1/identify-device`: `false` returns an error instead of sample data when the vision model fails. The chat never uses sample data; without a model it answers 503 `LLM_UNAVAILABLE`.

## How the assistant works

- **Limits:** 12 model steps. After 30 s no new tool calls start, product pages that have not answered by 35 s are left out, and the model answers with what it has; the whole message ends after 75 s. An answer that breaks off halfway is kept.
- **Links:** every link in a message, attached or typed, is opened before the model starts (the first 5), so the model never has to guess what is behind one. A link that fails is reported to the model as not opened, with the name in the address marked as only that.
- **Tools:** `buka_halaman` (any public page, in parts of 12,000 characters), `baca_ulasan` (Tokopedia reviews with counts worked out in code), `cari_web` (Tavily), `cari_barang` (Tokopedia's own search list, free, 30 products a page, with price limits and condition, at most 10 lists per message; Shopee through Tavily, without prices), `cek_barang` (up to 15 products from those lists at once: price and stock of the wanted variant, condition, rating, start of the description), `hitung_harga` (price per unit, order, differences, budget), `ajukan_pantauan` (prepares a Tokopedia price watch proposal without starting any background check until the user approves it).
- **Price watches:** `ajukan_pantauan` (with optional `varian`) only saves a `proposed` row once the finished answer is stored; only `POST /api/v1/watches/{id}/approve` activates a watch and runs the first direct Tokopedia check (capped at ~15 s). Re-approving an active watch from the same device with a different limit or duration updates it and re-runs the first check; same values or an empty body stay idempotent. Before each reply the model gets a fresh app note of watches belonging to that chat (not stored in history). A scheduler in `index.ts` claims due watches one at a time every minute (`FOR UPDATE SKIP LOCKED`) so shutdown stops right after the current check, checks them through `ShopQueue` without calling any LLM or Tavily, matches the exact variant and stock, retries scheduled failures after 1 hour, and marks deleted products or 8 consecutive scheduled failures `unavailable` (failed manual checks leave the schedule and failure count unchanged). Devices are isolated by a client-generated `X-Device-Id` UUID (max 5 active watches per device).
- **Reviews:** one POST to the endpoint that Tokopedia's own review page uses, without a login: the first 50 written reviews (200 when one variant is asked about), all of up to 30 with one or two stars, and the totals. It is not a documented API; when it fails, the review page still gives the first ten. The model gets numbers next to the texts: how many were read, of how many, per star, per variant, and how many mention a word.
- **Prices:** before every step the model gets the order and the differences of the opened products, and what is left of the amounts the user named. The answer is checked while it streams: a sentence that compares two prices is held back until it is complete, and when it contradicts the figures the client gets `reset` and the answer is written again (`rewritten=true` in the log). If that is wrong too, the right figures are put behind the sentence. Not caught: comparisons across sentences, "the cheapest", names that fit several products, prices the assistant never read, and anything that is not a price.
- **Finding products:** the prompt asks the model to first think of models or specs that fit the need and the budget, and to search for those names, because Tokopedia matches titles and a broad word returns accessories. Lists show product codes instead of links; the tools take a code or a link.
- **Cards:** only for products whose page was read, because the price in a list is often that of another size. `cek_barang` picks the variant by the numbers in its name, and the card gets the name, price, photo and link of that variant. It reads the candidates in the order given and stops when one and a half times the asked number fit. When the answer offers a product that was never read, its page is read and the answer is written once more. The model lists what the seller calls broken in `@RUSAK`; those never get a card, and neither does what the text says it dropped. If a card's own price is missing from the answer while the answer names the unique exact price of a near-identical listing from the same shop, `chooseCards()` swaps that card to the twin without calling the model again.
- **Ratings and unknown shops:** right before the answer the model gets every checked product with its rating. An answer that calls a rated product unrated, or miscounts them, is written once more. Lists put products with a rating or sales first, show one of the products whose title three or more unrated shops share, and say how many shops that are. When a card is for a product without rating and sales, the answer always says to pay and chat inside Tokopedia.
- **Several users at once:** requests to a shop wait in one queue in which messages take turns, so one message with 15 candidates does not hold up the others. A message that ran out of time, or whose client closed the connection, leaves the queue and stops; its answer is not stored. When time runs out, the answer uses what was read by then, and a first check that starts late still gets 10 s.
- **Voice:** the prompt describes a friend typing on a phone and shows four short examples with invented products. What the model still gets wrong is corrected in code while the answer streams (`dashes.ts`, `announcements.ts`): a dash becomes a comma, in a range a hyphen, and empty lead-ins such as "Satu catatan:" are left out. The same goes for suggestions, steps and the old answers sent back to the model; card titles stay as the shop wrote them.
- **Codes:** the model knows products as `BRG12`; the code is replaced by the product's name wherever it appears in the answer.
- **Scope:** shopping and products, including using, caring for and repairing them. Code, homework, politics and the like get one or two sentences back, without tools. This is the model's judgement, not a filter.
- **Memory:** nothing is kept between chats. Within a chat everything the user and the assistant said stays in the conversation, however long it gets.
- **What shops give:** Tokopedia products, reviews and search lists are read with ordinary requests, at least half a second apart for all users together (`REQUEST_GAP_MS`; 220 pages at 800 down to 400 ms brought no refusal on 2026-12-28), cached 6 hours; one that hangs for 3 s is asked once more, which Tokopedia usually answers at once; after a refusal the shop is left alone for 10 minutes. Shopee gives name, photo, variants, description and star counts, but no price and no review texts.
- **Sources:** `sources` leaves out the pages and reviews of products that have a card. An answer has at most 10 cards.
- **Safety:** only `http(s)` on the default ports and public addresses, checked when the socket connects and again at every redirect, with limits on time and size (3 MB). Page text is wrapped and marked as data. These measures lower the risk of instructions hidden in pages; they do not remove it.
- **Long chats:** the whole conversation with its tool results is stored for 7 days. What is sent to the model gets shorter with age: pages from the previous message are cut to 6,000 characters, older ones to 1,500, and after 6 messages only the text remains. Opened products are repeated in every message.
- **Log:** one line per message with steps, tokens (total, cached, written), time, credits, searches, pages and cache hits.
- **Known weak spots** (28 December 2026, some 60 real chats): when asked for ten products, one that the answer itself warns about, such as a laptop with a dead graphics card, often still gets a card. Now and then the best class of product is missed, because Tokopedia only finds titles that hold every word. A question outside shopping is sometimes answered in one sentence before the refusal. Most answers with a search take 15 to 30 seconds, and over 40 when Tokopedia is slow. "Many say" for two reviews still happens.

## Example `curl` Requests

### 1. Health check

```bash
curl -s http://localhost:8000/health
```

### 2. Ask something

```bash
curl -s -X POST http://localhost:8000/api/v1/chat \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -d '{
    "message": "mending mana buat home server?",
    "links": [
      { "url": "https://tk.tokopedia.com/ZStLTusPV/" },
      { "url": "https://tk.tokopedia.com/ZStLTyXdv/" }
    ]
  }'
```

The answer has `session_id`, `answer` (light Markdown), `cards`, `sources` and `suggestions`. Continue with `{ "session_id": "ses_...", "message": "garansinya gimana?" }`. A session ends 7 days after its last use: `404` (`SESSION_NOT_FOUND`). `503` (`DATABASE_UNAVAILABLE`) means chats cannot be continued right now; new ones still work, with `session_id: null`.

### 3. The same, while it is being written (SSE)

```bash
curl -N -s -X POST http://localhost:8000/api/v1/chat/stream \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -d '{ "message": "rice cooker kecil buat kos, budget 300 ribu" }'
```

Events: `step` (what is being done; the same `id` comes again with `status: "done"` and possibly another `message`), `text` (`delta` to append), `reset` (drop the text shown so far, it was a note between steps or is being corrected), and last `done` (the whole response) or `error`.

### 4. Identify a device from a photo (`POST /api/v1/identify-device`)

```bash
curl -s -X POST http://localhost:8000/api/v1/identify-device \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -F "file=@/path/to/macbook.jpg"
```

### 5. Send feedback (`POST /api/v1/feedback`)

```bash
curl -s -i -X POST http://localhost:8000/api/v1/feedback \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -d '{ "id": "7f9c2f0e-3a51-4c0b-9b53-0d5a7c1e2f34", "kind": "answer", "rating": "down",
        "comment": "harganya beda sama di toko", "question": "mending mana?", "answer": "Ambil yang ThinkCentre." }'
```

`204` without a body. The same `id` again replaces everything that was sent before, so a field that is left out the second time is gone; `rating: "none"` takes a thumb back. `kind: "general"` needs a `comment` and has no `rating`. Invalid input is `400` here, not `422`. Comments and answers are never written to the log.

### 6. Price watches (`/api/v1/watches/*`)

All watch endpoints require `X-API-Key` and `X-Device-Id` (UUID):

```bash
DEVICE_ID="11111111-2222-4333-8444-555555555555"

# Approve a proposal returned in chat response `proposal.id` (optional target_price_idr / days overrides)
curl -s -X POST http://localhost:8000/api/v1/watches/$PROPOSAL_ID/approve \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -H "X-Device-Id: $DEVICE_ID" \
  -d '{ "target_price_idr": 340000, "days": 14 }'

# List watches for this device (active first, then newest)
curl -s http://localhost:8000/api/v1/watches \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -H "X-Device-Id: $DEVICE_ID"

# Trigger an on-demand check (returns cached state if checked < 1 minute ago)
curl -s -X POST http://localhost:8000/api/v1/watches/$PROPOSAL_ID/check \
  -H "X-API-Key: $SIPASTI_API_KEY" \
  -H "X-Device-Id: $DEVICE_ID"

# Reject a proposal (204, idempotent) or delete a watch (204, idempotent)
curl -s -i -X POST http://localhost:8000/api/v1/watches/$PROPOSAL_ID/reject \
  -H "X-API-Key: $SIPASTI_API_KEY" -H "X-Device-Id: $DEVICE_ID"
curl -s -i -X DELETE http://localhost:8000/api/v1/watches/$PROPOSAL_ID \
  -H "X-API-Key: $SIPASTI_API_KEY" -H "X-Device-Id: $DEVICE_ID"
```

## Reading the feedback

```bash
npm run feedback    # number of thumbs, answers with a thumb down and general feedback, newest first
```

Or in any PostgreSQL client:

```sql
SELECT updated_at, comment, question, answer FROM feedback WHERE rating = 'down' ORDER BY updated_at DESC;
```

Feedback is kept until someone deletes it, also after its chat has expired.
