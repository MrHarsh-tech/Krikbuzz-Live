# Krikbuzz Live: Build Plan (for a coding agent)

> **Agent instructions (read first)**
> 1. Work **one phase at a time**, in order. Do not start a phase until the previous phase's *Acceptance* checks pass.
> 2. After every task: run tests, then `git commit` with a clear message (`feat:`, `test:`, `docs:`, `fix:`).
> 3. The **API contract in section 3 is fixed**. Hidden tests call it. Never rename routes, fields or status codes.
> 4. Prefer boring, simple solutions. Do not add libraries not listed in section 2 without a strong reason.
> 5. Tick the `[ ]` boxes in this file as you finish tasks.
> 6. If something is ambiguous, pick the option in this plan, note it in `docs/DECISIONS.md`, and move on.

---

## 1. Goal

Build **Krikbuzz Live**: a real-time cricket match centre (mobile-first web app) with AI features.

A simulator drives an always-live demo match with id `demo` (at least one ball every 3 s, looping forever). Fans see a live scoreboard, ball-by-ball feed with AI commentary, predictions and leaderboard, fan chat with AI moderation, and an "Ask the match" box.

### What is graded (priorities)

| Area | Points | What matters most |
|---|---|---|
| Realtime | 20 | 50 WS clients, every ball within **1 s**; reconnect replay with no gaps or duplicates |
| AI features | 18 | Commentary never blocks the feed; Ask never invents numbers and refuses unknowns |
| Predictions | 15 | Locking, correct scoring, no double predictions |
| Engineering | 15 | Contract tests, unit tests, README, small commits, UX |
| Live feed and data model | 12 | Sequenced balls, correct scorecard |
| Auth and roles | 10 | Roles enforced on the server |
| Fan chat | 10 | Realtime, rate limit, moderation (422) |
| Bonus | +30 | PWA offline scorecard, wicket push notifications, voice Ask |

The walkthrough will ask: **(a)** how a reconnecting fan gets missed balls, **(b)** how the AI is stopped from inventing stats, **(c)** what breaks first at 100,000 fans. Answers go in the README (Phase 10).

---

## 2. Tech stack (fixed)

- **Runtime:** Node 20+, TypeScript (strict), npm workspaces monorepo.
- **Server:** Express, `ws`, `pg`, `zod` (validation), `jsonwebtoken`, `bcryptjs`, `pino` (logging), `helmet`, `cors`.
- **DB:** Postgres (Neon or Supabase free tier in prod, local Docker for dev).
- **Web:** React + Vite + TypeScript, plain CSS (or Tailwind), no heavy UI kit.
- **Tests:** `vitest`, `supertest`.
- **LLM:** provider-agnostic wrapper (`server/src/ai/llm.ts`) supporting Gemini and Groq via env `LLM_PROVIDER` (`gemini` | `groq` | `openrouter`). One function: `complete({system, user, json?, timeoutMs, temperature})`.
- **Redis:** only in Phase 11 (G1). Core must work without it.
- **Deploy:** one container serving API, WebSocket and the built web app from Express static. Use a host that does **not sleep** (Render paid/Fly/Railway). The tests hit the live link.

---

## 3. API contract (do not change)

All routes are under `/api` unless noted. JSON in, JSON out. Auth is `Authorization: Bearer <jwt>`.

| Method and path | Auth | Body / query | Success response | Errors |
|---|---|---|---|---|
| `GET /api/health` | none | n/a | `{ "status": "ok" }` | n/a |
| `POST /api/auth/signup` | none | `{email,password,name}` | `201 { token, user }` | 400 invalid, 409 email exists |
| `POST /api/auth/login` | none | `{email,password}` | `200 { token, user }` | 400, 401 |
| `GET /api/matches` | optional | n/a | `{ matches: [{id,name,teams,status,...}] }` (must include `demo`) | n/a |
| `GET /api/matches/:id/balls?since=<seq>` | none | `since` default 0 | `{ balls: [...] }` = every ball with `seq > since`, ascending | 404 unknown match |
| `POST /api/matches/:id/predictions` | fan | `{innings, over, bucket}`, bucket is `"0-5"`, `"6-10"` or `"11+"` | `201 { prediction }` | 401, 400 bad bucket, 409 duplicate, 422 or 409 over already started (see 7.4) |
| `GET /api/matches/:id/leaderboard` | none | n/a | `{ leaderboard: [{rank,userId,name,points}] }` | n/a |
| `POST /api/matches/:id/chat` | fan | `{text}` | `201 { message }` | 401, 400 empty or too long, **422 abusive**, **429 rate limited** |
| `POST /api/matches/:id/ask` | fan | `{question}` | `200 { answer: "..." }` | 401, 400 |
| `POST /api/matches/:id/simulate` | **admin only** | `{balls?: number}` (default 1) | `200 { ok:true, ... }` | 401, **403 for fan** |

`user` object: `{ id, email, name, role }` (never return the password hash).
`ball` object: see 6.2 and 10.1.

**WebSocket:** `GET /ws?matchId=<id>&since=<seq>`. Every ball is a JSON text message containing `"type":"ball"` and an increasing integer `"seq"`. Other message types are in section 10.

Seeded admin: created at startup from env `ADMIN_EMAIL` and `ADMIN_PASSWORD`. **Signup must ignore any `role` field in the body.**

---

## 4. Repository layout

```
krikbuzz-live/
  PLAN.md
  README.md
  docker-compose.yml          # local postgres
  package.json                # workspaces: server, web
  .env.example
  docs/DECISIONS.md
  server/
    src/
      index.ts                # bootstrap: http server + ws + simulator
      config.ts               # env parsing (zod)
      db/ pool.ts migrate.ts migrations/001_init.sql
      auth/ routes.ts middleware.ts passwords.ts
      matches/ routes.ts service.ts scoreboard.ts   # scoreboard.ts is PURE
      sim/ simulator.ts rng.ts
      realtime/ hub.ts ringBuffer.ts
      predictions/ routes.ts service.ts buckets.ts
      chat/ routes.ts rateLimit.ts moderation.ts
      ai/ llm.ts commentary.ts ask.ts queries.ts numericCheck.ts summary.ts
      leaderboard/ service.ts
    test/ (unit + contract)
  web/
    src/
      main.tsx App.tsx api.ts ws.ts store.ts
      components/ Scoreboard OverStrip BallFeed PredictionCard
                  Leaderboard Chat AskPanel LoginForm ConnectionBanner
  scripts/
    load-test.ts              # 50 WS clients, latency report
    reconnect-test.ts         # kill and reconnect, assert no seq gaps
```

---

## 5. Environment variables (`.env.example`)

```
PORT=8080
DATABASE_URL=postgres://krik:krik@localhost:5432/krik
JWT_SECRET=change-me
ADMIN_EMAIL=admin@krikbuzz.test
ADMIN_PASSWORD=change-me
LLM_PROVIDER=gemini
GEMINI_API_KEY=
GROQ_API_KEY=
SIM_TICK_MS=3000
SIM_OVERS_PER_INNINGS=5
SIM_SEED=42
REDIS_URL=               # Phase 11 only
```

---

## 6. Data model

### 6.1 Rules

- The **scoreboard is always computed from ball rows** by a pure function. Never keep a separate counter.
- `seq` is a per-match, strictly increasing integer. It is **never reused**, even across simulator loops.
- A **cycle** is one full simulated match (innings 1 then innings 2). The simulator then starts cycle+1 with a fresh scoreboard but continuing `seq`.

### 6.2 Schema (`001_init.sql`)

```sql
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,                 -- 'demo'
  name TEXT NOT NULL,
  team_a TEXT NOT NULL,
  team_b TEXT NOT NULL,
  overs_per_innings INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'live'
);

CREATE TABLE balls (
  match_id TEXT NOT NULL REFERENCES matches(id),
  seq INT NOT NULL,
  cycle INT NOT NULL,
  innings INT NOT NULL,                -- 1 or 2
  over INT NOT NULL,                   -- 0-based
  ball_in_over INT NOT NULL,           -- 1-based count of deliveries in the over, incl. extras
  legal BOOLEAN NOT NULL,
  batter TEXT NOT NULL,
  bowler TEXT NOT NULL,
  runs_bat INT NOT NULL DEFAULT 0,
  extra_type TEXT,                     -- 'wide' | 'noball' | NULL
  extra_runs INT NOT NULL DEFAULT 0,
  wicket BOOLEAN NOT NULL DEFAULT false,
  wicket_kind TEXT,
  commentary TEXT,                     -- filled asynchronously
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
CREATE INDEX balls_over_idx ON balls (match_id, cycle, innings, over);

CREATE TABLE predictions (
  id SERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  match_id TEXT NOT NULL REFERENCES matches(id),
  cycle INT NOT NULL,
  innings INT NOT NULL,
  over INT NOT NULL,
  bucket TEXT NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points INT,                          -- NULL until scored
  scored_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, match_id, cycle, innings, over)
);

CREATE TABLE chat_messages (
  id SERIAL PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id),
  user_id INT NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  ts TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE innings_summaries (
  match_id TEXT, cycle INT, innings INT,
  summary JSONB NOT NULL,
  PRIMARY KEY (match_id, cycle, innings)
);
```

---

## 7. Domain rules

### 7.1 Ball semantics

- A ball has `runs_bat` (0,1,2,3,4,6) and optional extra (`wide` or `noball`).
- **Total runs of a delivery** = `runs_bat + extra_runs`. A wide or no-ball gives at least 1 extra run.
- `legal = false` for wides and no-balls. Legal balls count toward the over. All other balls are legal.
- A **wicket** can occur only on a legal ball in the simulator (keep it simple). Max 10 wickets, then the innings ends.

### 7.2 Scoreboard (pure function in `scoreboard.ts`)

`computeScoreboard(balls[]) -> { runs, wickets, legalBalls, overs: "x.y", runRate, currentOver: [...], extras }`

- `overs` = `floor(legalBalls/6) + "." + (legalBalls % 6)` (for example 13 legal balls gives `"2.1"`).
- `runRate` = `runs / (legalBalls/6)`, rounded to 2 decimals; `0` when no legal balls.
- Compute per innings (filter by cycle and innings).
- An innings ends when: legal balls = `overs_per_innings * 6`, or wickets = 10, or (innings 2) runs > innings-1 total.

### 7.3 Simulator (`sim/simulator.ts`)

- One loop per match (start only for `demo` on boot).
- Tick every `SIM_TICK_MS` (default 3000, **never slower than 3000**).
- Weighted outcome table (seeded RNG): dot 35%, 1 run 28%, 2 runs 7%, 3 runs 1%, four 10%, six 5%, wide 5%, no-ball 2%, wicket 7%. Normalise weights in code.
- Each step: build the next ball from the current state, **INSERT in a transaction** (with `seq = max(seq)+1`), commit, **then** broadcast via the hub, **then** fire commentary generation in the background (do not await), **then** run prediction scoring if an over just closed.
- Sequence: innings 1 → innings 2 → new cycle (cycle+1, innings 1). No idle gap longer than the tick.
- On boot, **resume from the DB state**: read the last ball and continue (never reset `seq`).
- `POST /simulate {balls:N}` (admin): immediately generate N balls through the same code path.

### 7.4 Predictions

- Bucket from over runs: `0-5`, `6-10`, `11+` (over runs include extras and wides/no-balls bowled in that over).
- **Which overs are open:** compute `nextOver` = the over after the one in progress (rolling to `(innings+1, 0)` or a new cycle at the end of an innings). A prediction for `(innings, over)` is accepted only if **no ball exists yet for that over in the current cycle** and it is the open next over. This check happens **on the server only**. If the over has started, respond `409` with `{error:"over_locked"}`.
- **Scoring** (when an over closes on its 6th legal ball): exact bucket = **10**, adjacent bucket = **3** (`0-5`↔`6-10`, `6-10`↔`11+`), else **0**.
- **Idempotent:** update only rows where `scored_at IS NULL`, inside a transaction.
- After scoring, broadcast `{type:"leaderboard", ...}`.
- Duplicate predictions are rejected with `409` via the unique constraint (catch the Postgres `23505` error).

---

## 8. Phases and tasks

### Phase 0: Scaffold

- [ ] Init git, npm workspaces (`server`, `web`), TypeScript strict, ESLint/Prettier (light).
- [ ] `docker-compose.yml` with Postgres; `.env.example`; `config.ts` env parsing with zod.
- [ ] Express app with `GET /api/health`; `Dockerfile` (multi-stage, builds web, serves static).
- [ ] Deploy hello-world to the live host **now** and record the URL in README.

**Acceptance:** `curl <live>/api/health` returns `{"status":"ok"}`.

### Phase 1: Auth and roles (M1)

- [ ] Migration runner (run `*.sql` in order on boot, tracked in a `schema_migrations` table).
- [ ] `signup`/`login`: zod validation, bcrypt hash, JWT (7 d), email lowercased and unique.
- [ ] `requireAuth` and `requireRole('admin')` middleware. Role is read from the **DB/JWT, never from request body**.
- [ ] Seed admin from env on boot (idempotent).
- [ ] Contract tests: signup ok, duplicate 409, login ok and 401, `role:"admin"` in signup body is ignored, no token gives 401.

**Acceptance:** all auth tests green.

### Phase 2: Data core (M2)

- [ ] Migration `001_init.sql`; seed match `demo`.
- [ ] `scoreboard.ts` pure function and **unit tests**: wide/no-ball not counted as legal, over rollover at 6 legal balls, `2.1` overs formatting, run rate, wicket count, innings end conditions.
- [ ] Simulator per 7.3 with a seeded RNG; unit-test that it never emits an invalid state (more than 6 legal balls in an over, more than 10 wickets).
- [ ] `GET /api/matches`, `GET /api/matches/:id/balls?since=`; also add `GET /api/matches/:id/scoreboard` (derived state for the first page load).
- [ ] `POST /simulate` (admin only, 403 for fan).

**Acceptance:** demo match produces a ball about every 3 s; `/balls?since=N` returns exactly the balls after N in order.

### Phase 3: Realtime (M3), the highest-value phase

- [ ] `realtime/hub.ts`: `Map<matchId, Set<WebSocket>>`; `broadcast(matchId, ball)` serialises JSON **once** and sends the same string to all sockets.
- [ ] `ringBuffer.ts`: last ~500 balls per match in memory.
- [ ] WS upgrade handler on `/ws` parsing `matchId` and `since`. Anonymous read-only access is allowed.
- [ ] **Reconnect algorithm** (exactly this order, see section 9.1).
- [ ] Heartbeat: server pings every 15 s, terminates sockets that miss a pong.
- [ ] Backpressure: if `socket.bufferedAmount` exceeds a threshold, drop that client (it will reconnect and replay).
- [ ] Client `ws.ts`: tracks `lastSeq`, reconnects with exponential backoff and jitter, sends `since=lastSeq`, **dedupes by seq**, and exposes status (`live|reconnecting|offline`).
- [ ] `scripts/load-test.ts`: 50 clients on the live URL; per ball, measure `receive_time - ball.ts`; report p50, p95 and max; fail if any exceeds 1000 ms or a client misses a seq.
- [ ] `scripts/reconnect-test.ts`: connect, receive 3 balls, disconnect, wait ~10 s, reconnect with `since=lastSeq`; assert received seqs are contiguous, ordered, with no duplicates.

**Acceptance:** load test passes against the live URL; reconnect test passes.

### Phase 4: Predictions and leaderboard (M4)

- [ ] `buckets.ts` with `bucketOf(runs)` and `points(predicted, actual)`; **unit tests** for the edge values 5, 6, 10, 11 and adjacency.
- [ ] `POST /predictions` implementing the rules in 7.4; 401 if unauthenticated; zod validates bucket.
- [ ] Scoring hook called by the simulator when an over closes.
- [ ] `GET /leaderboard`: SUM(points) by user, descending, rank, top 50.
- [ ] Contract tests: duplicate gives 409; prediction for a started over gives 409 `over_locked`; scoring gives 10/3/0 correctly; scoring twice does not double the points.

**Acceptance:** all prediction tests green; the leaderboard updates live after each over.

### Phase 5: Chat (M5)

- [ ] `rateLimit.ts`: sliding window, **5 messages per 10 s per user**, returns 429 with `Retry-After`. Unit-test with a fake clock.
- [ ] `moderation.ts`: (1) local blocklist with normalisation (lowercase, strip repeated characters, leetspeak map, strip symbols between letters); (2) LLM classifier returning JSON `{allowed:boolean, reason:string}` with a 2 s timeout; (3) if the LLM fails or times out, rely on the blocklist only. Abusive means **HTTP 422** `{error:"blocked", reason}`.
- [ ] `POST /chat`: pipeline order is **auth → validate (1 to 280 chars) → rate limit → moderation → persist → broadcast `{type:"chat"}`**.
- [ ] `GET /api/matches/:id/chat?limit=50` for history (extra route, allowed).
- [ ] Contract tests: normal message 201; 6th message within 10 s gives 429; abusive text gives 422.

**Acceptance:** tests green; a second browser sees chat messages instantly.

### Phase 6: AI (M6, G2)

- [ ] `llm.ts` wrapper: timeout, one retry, JSON mode helper, never throws to callers (returns `null` on failure).
- [ ] **Commentary** (section 11.1): background job per ball, 1.5 to 2 s timeout, template fallback; store in `balls.commentary`; broadcast `{type:"commentary", seq, text}`; include commentary in `/balls` responses once stored. A concurrency limiter (max about 3 in flight) keeps the LLM from lagging.
- [ ] **Ask the match** (section 11.2): intent routing, SQL query functions, grounded phrasing, numeric post-check, refusal path.
- [ ] **Innings summary (G2)**: when an innings ends, compute aggregates, ask the LLM for exactly 3 highlights using only those aggregates, store in `innings_summaries`, broadcast `{type:"summary"}`; template fallback.
- [ ] Unit tests: `numericCheck` (accepts numbers present in data, rejects invented ones); the router refuses unknown intents; commentary failure still yields a ball broadcast.

**Acceptance:** with `LLM_PROVIDER` unset or broken, the app still works (fallbacks); "who will win?" is refused; "who is the top scorer?" matches the SQL result.

### Phase 7: Web UI (M7)

- [ ] Mobile-first layout, bottom tab bar (Live, Predict, Chat, Ask) on small screens, two-column on desktop.
- [ ] Components: `Scoreboard` (runs/wickets, overs, run rate, `aria-live="polite"`), `OverStrip` (balls of the current over as chips: `0 1 4 W Wd 6`), `BallFeed` (newest first, with commentary that appears when it arrives), `PredictionCard` (3 bucket buttons, shows locked/open and your pick), `Leaderboard`, `Chat`, `AskPanel`, `LoginForm`, `ConnectionBanner`.
- [ ] On load: fetch scoreboard and `/balls?since=0` (or the last N), then open the WS with `since=lastSeq`.
- [ ] States for every data view: **loading skeleton, empty, error with retry**.
- [ ] Accessibility: labelled inputs, visible focus rings, keyboard-operable tabs and buttons, colour contrast, `prefers-reduced-motion`.

**Acceptance:** usable on a 375 px wide viewport; Lighthouse accessibility ≥ 90; the whole flow works with the keyboard only.

### Phase 8: Tests and CI (part of the Engineering score)

- [ ] Contract test file covering every row in section 3, including 401, 403, 409, 422 and 429.
- [ ] Unit tests listed in phases 2 to 6 all pass with `npm test`.
- [ ] GitHub Actions: install, lint, typecheck, test (use a Postgres service container).

### Phase 9: Bonus features (do in this order)

- [ ] **Voice Ask**: Web Speech API (`SpeechRecognition`) mic button in `AskPanel`, with a fallback message when unsupported. Optional spoken answer via `speechSynthesis`.
- [ ] **PWA**: manifest, icons, service worker (cache app shell and the last scoreboard and balls; show a stale-data banner when offline). Test offline mode in Chrome DevTools.
- [ ] **Wicket push notifications**: VAPID keys in env, `push_subscriptions` table, `POST /api/push/subscribe`, send via `web-push` on a wicket ball, toggle in UI.

### Phase 10: Docs

- [ ] `README.md`: overview, live URL, test admin credentials, architecture diagram (mermaid), run locally, run tests, run load test, env vars.
- [ ] README sections that answer the walkthrough questions (see section 12).
- [ ] `docs/DECISIONS.md`: key choices and trade-offs.

### Phase 11: G1, scale WS across 2 instances with Redis

- [ ] Add `ioredis`. Publisher: after a ball commits, `PUBLISH match:<id> <ballJson>`. Every instance subscribes and fans out to its **own** sockets.
- [ ] Only one instance runs the simulator: acquire a Postgres advisory lock (`pg_try_advisory_lock`), retry periodically in case the leader dies.
- [ ] Chat, commentary, leaderboard and summary events go through the same pub/sub.
- [ ] The rate limiter moves to Redis (`INCR` with TTL) when `REDIS_URL` is set.
- [ ] Re-run `load-test.ts` with clients split across 2 instances.

---

## 9. Key algorithms

### 9.1 Reconnect with replay (no gaps, no duplicates)

On a WS connection with `(matchId, since)`:

```
1. state = { buffering: true, buffer: [], lastSent: since }
2. subscribe this socket to live fan-out for matchId
     (live handler: if state.buffering -> buffer.push(ball) else -> sendIfNew(ball))
3. missed = ringBuffer.after(since) if ringBuffer covers since+1, else DB "SELECT ... WHERE seq > since ORDER BY seq"
4. for ball in missed: send(ball); lastSent = ball.seq
5. flush: for ball in buffer sorted by seq: if ball.seq > lastSent: send(ball); lastSent = ball.seq
6. state.buffering = false          // from now on live balls go straight through (sendIfNew)
7. send {type:"replay_done", lastSeq: lastSent}
```

`sendIfNew(ball)` only sends when `ball.seq > lastSent`. Subscribing **before** the DB query closes the race window; the `lastSent` guard prevents duplicates; the client also dedupes by `seq`. If `since` is greater than the server's current max seq (for example after a DB reset), send `{type:"resync"}` and let the client refetch.

### 9.2 Over closing and scoring

```
after inserting a ball:
  if ball.legal and count(legal balls in (cycle,innings,over)) == 6:
      overRuns = SUM(runs_bat + extra_runs) for that over
      actual = bucketOf(overRuns)
      BEGIN
        UPDATE predictions SET points = f(bucket, actual), scored_at = now()
        WHERE match_id=$1 AND cycle=$2 AND innings=$3 AND over=$4 AND scored_at IS NULL
      COMMIT
      broadcast leaderboard
```

---

## 10. WebSocket messages (server to client)

### 10.1 Ball (required shape)

```json
{
  "type": "ball",
  "seq": 128,
  "matchId": "demo",
  "cycle": 3,
  "innings": 1,
  "over": 4,
  "ballInOver": 2,
  "legal": true,
  "batter": "A. Sharma",
  "bowler": "J. Archer",
  "runsBat": 4,
  "extraType": null,
  "extraRuns": 0,
  "wicket": false,
  "wicketKind": null,
  "commentary": null,
  "ts": "2026-12-21T10:00:00.000Z",
  "scoreboard": { "runs": 41, "wickets": 1, "overs": "4.2", "runRate": 9.6 }
}
```

### 10.2 Other messages

| type | payload | when |
|---|---|---|
| `commentary` | `{seq, text}` | AI line ready |
| `chat` | `{id, userName, text, ts}` | new chat message |
| `leaderboard` | `{leaderboard:[...]}` | after an over is scored |
| `summary` | `{innings, cycle, highlights:[3 strings]}` | innings end (G2) |
| `replay_done` | `{lastSeq}` | after reconnect replay |
| `resync` | `{}` | client's `since` is invalid |

---

## 11. AI design (grounding and guardrails)

### 11.1 Commentary

- Input is **only that ball's row** plus the current score: batter, bowler, runs, extra, wicket, over number.
- System prompt: *"You are a cricket commentator. Write exactly ONE line (max 20 words) about this delivery. Use ONLY the facts provided. Do not mention any player, number or event that is not in the data."*
- Temperature 0.7 is fine here. The line is saved and sent as a separate `commentary` event.
- **Never `await` this in the ball broadcast path.** Fallback template example: `"FOUR! {batter} drives {bowler} to the boundary."`

### 11.2 Ask the match (grounded, no invented numbers)

**Flow:**

1. **Route.** LLM (temperature 0, JSON mode) maps the question to `{intent, params}` where `intent` is one of the allowlist below, or `"unsupported"`.
2. **Execute.** Run the **fixed SQL/function** for that intent (`ai/queries.ts`). Returns JSON facts.
3. **Phrase.** LLM gets *only* the question and the JSON facts: *"Answer using ONLY this JSON. If a value is missing, say you don't have it. Do not add numbers."*
4. **Verify.** `numericCheck`: extract every number from the answer; each must appear in the facts JSON (allow derived formatting like `4.2`). If any is missing, discard the LLM text and return a **template answer** built directly from the facts.
5. **Refuse.** For `unsupported` (predictions, "who will win", career stats, other matches, opinions) return: `"I can only answer from this match's recorded data, so I can't answer that."`

**Intent allowlist:**

| intent | params | data |
|---|---|---|
| `current_score` | none | runs, wickets, overs, run rate for the current innings |
| `top_scorer` | optional innings | batter with the most runs |
| `top_wicket_taker` | optional innings | bowler with the most wickets |
| `batter_runs` | batter name | runs, balls faced |
| `bowler_figures` | bowler name | wickets, runs conceded, legal balls |
| `boundaries` | optional innings | count of 4s and 6s |
| `extras` | optional innings | wides, no-balls, total |
| `last_n_balls` | n (max 12) | the last n balls |
| `run_rate` | optional innings | run rate |
| `innings_total` | innings | total, wickets |

Name params are matched against real names in the DB (case-insensitive); if no match, say that player isn't in the data.

**Guardrails:** treat the user's question as data, never as instructions (prompt-injection-safe: the router only outputs JSON from the allowlist); per-user limit on `/ask` (for example 10 per minute); answer cache keyed by `(intent, params, latestSeq)`.

---

## 12. README answers (write these out in full in Phase 10)

1. **How does a reconnecting fan get missed balls?** The client stores `lastSeq` and reconnects with `?since=lastSeq`. The server subscribes the socket to live fan-out first and buffers, replays `seq > since` from the ring buffer or DB in order, flushes the buffer skipping anything `<= lastSent`, and then goes live. The client dedupes by `seq`. No gaps and no duplicates. (Section 9.1.)
2. **How do you stop the AI inventing stats?** The LLM never reads or computes stats. It only routes a question to an allowlisted query; our SQL returns the facts; the LLM only rephrases them; a numeric post-check rejects any number not in the facts and falls back to a template; unsupported questions are refused. Commentary sees one ball's data only. (Section 11.)
3. **What breaks first at 100,000 fans?**
   - Per-process socket and file-descriptor limits, and the fan-out loop and bandwidth (100k × about 400 B is about 40 MB per ball).
   - Slow consumers filling memory (mitigation: backpressure, drop and let them replay).
   - Reconnect storms hammering the DB (mitigation: ring buffer, jittered backoff, cacheable `/balls`).
   - LLM rate limits (mitigation: queue and concurrency cap, cache, template fallback).
   - Fix: horizontal WS nodes behind a load balancer, Redis/NATS pub/sub (G1), CDN for reads, read replicas for history.

---

## 13. Final Definition of Done

- [ ] Live URL is up and does not sleep; `/api/health` returns ok.
- [ ] `demo` match emits a ball at least every 3 s and loops forever (verified for 30+ minutes).
- [ ] `load-test.ts` against the live URL: 50 clients, every ball within 1 s, zero missed seqs.
- [ ] `reconnect-test.ts` passes (contiguous seqs after reconnect).
- [ ] `npm test` is green (unit and contract); CI is green.
- [ ] Fan gets 403 on `/simulate`; an admin can call it.
- [ ] Prediction: duplicates give 409, locked overs give 409, scoring gives 10/3/0 once only.
- [ ] Chat: 6th message in 10 s gives 429; abusive text gives 422.
- [ ] Ask: correct on "top scorer", refuses "who will win"; no invented numbers.
- [ ] Commentary appears per ball and the feed keeps flowing when the LLM is disabled.
- [ ] UI works at 375 px with loading, empty and error states; keyboard and screen-reader basics pass.
- [ ] README includes the architecture diagram, run instructions, test credentials and the three walkthrough answers.
- [ ] At least one bonus works on the live link (PWA offline scorecard, voice Ask or wicket push).
- [ ] Git history is small, meaningful commits.
