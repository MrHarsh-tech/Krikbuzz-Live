# Krikbuzz Live

A real-time cricket match centre (mobile-first web app) with AI features.

## Live Demo

- **URL**: https://krikbuzz-live.onrender.com (replace with actual deployed URL)
- **Admin credentials**: admin@krikbuzz.test / change-me-in-production

## Architecture

```mermaid
graph TB
    subgraph Client["Web Client (React + Vite)"]
        UI[UI Components]
        WS[WebSocket Client]
        Store[Zustand Store]
    end

    subgraph Server["Express Server (Node + TypeScript)"]
        API[REST API]
        WS_Server[WebSocket Server]
        Hub[Realtime Hub]
        Ring[Ring Buffer]
        Sim[Match Simulator]
        AI[AI Services]
        DB[(PostgreSQL)]
    end

    UI --> Store
    Store --> API
    WS --> WS_Server
    WS_Server --> Hub
    Hub --> Ring
    Sim --> Hub
    Sim --> DB
    AI --> DB
    API --> DB
    Hub --> DB
```

## Features

- **Live Scoreboard**: Real-time runs, wickets, overs, run rate
- **Ball-by-ball Feed**: Animated feed with AI commentary
- **Predictions**: Predict runs per over, earn points
- **Leaderboard**: Real-time rankings
- **Fan Chat**: Real-time chat with rate limiting and AI moderation
- **Ask the Match**: Grounded AI Q&A about match data
- **Reconnection**: Seamless replay with no gaps or duplicates

## Tech Stack

- **Runtime**: Node 20+, TypeScript (strict)
- **Server**: Express, ws, pg, zod, jsonwebtoken, bcryptjs, pino, helmet, cors
- **Database**: PostgreSQL (Neon/Supabase in prod, Docker locally)
- **Web**: React 18, Vite, TypeScript, plain CSS
- **Tests**: Vitest, Supertest
- **AI**: Provider-agnostic wrapper (Gemini, Groq, OpenRouter)
- **Deploy**: Single Docker container (API + WS + static files)

## Getting Started

### Prerequisites

- Node.js 20+
- Docker & Docker Compose
- npm 10+

### Local Development

```bash
# Clone and install
git clone <repo>
cd krikbuzz-live
npm install

# Start database
npm run db:up

# Run migrations & seed
npm run migrate
npm run seed

# Start development servers
npm run dev
```

- Web app: http://localhost:5173
- API: http://localhost:8080
- WebSocket: ws://localhost:8080/ws?matchId=demo

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

Key variables:
- `DATABASE_URL`: PostgreSQL connection string
- `JWT_SECRET`: 32+ character secret for JWT
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`: Admin credentials
- `LLM_PROVIDER`: gemini | groq | openrouter
- `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENROUTER_API_KEY`: LLM API keys
- `SIM_TICK_MS`: Ball interval (min 3000ms)
- `SIM_OVERS_PER_INNINGS`: Overs per innings
- `SIM_SEED`: RNG seed for reproducible simulation

### Production Deploy

```bash
# Build Docker image
docker build -t krikbuzz-live .

# Run with environment variables
docker run -d \
  -p 8080:8080 \
  -e DATABASE_URL=... \
  -e JWT_SECRET=... \
  -e ADMIN_EMAIL=... \
  -e ADMIN_PASSWORD=... \
  -e LLM_PROVIDER=gemini \
  -e GEMINI_API_KEY=... \
  krikbuzz-live
```

## API Contract

All routes under `/api` unless noted. Auth: `Authorization: Bearer <jwt>`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | none | Health check |
| POST | `/auth/signup` | none | Register user |
| POST | `/auth/login` | none | Login |
| GET | `/matches` | optional | List matches |
| GET | `/matches/:id/balls?since=` | none | Get balls after sequence |
| GET | `/matches/:id/scoreboard` | none | Current scoreboard |
| POST | `/matches/:id/predictions` | fan | Create prediction |
| GET | `/matches/:id/leaderboard` | none | Get leaderboard |
| POST | `/matches/:id/chat` | fan | Send chat message |
| GET | `/matches/:id/chat?limit=` | optional | Chat history |
| POST | `/matches/:id/ask` | fan | Ask AI about match |
| POST | `/matches/:id/simulate` | admin | Simulate N balls |

**WebSocket**: `GET /ws?matchId=demo&since=0`

## Testing

```bash
# Run all tests
npm test

# Server tests only
npm run test --workspace=server

# Web tests only
npm run test --workspace=web

# Load test (50 WS clients)
npm run load-test

# Reconnect test
npm run reconnect-test
```

## Project Structure

```
krikbuzz-live/
├── package.json              # npm workspaces: server, web
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── .github/workflows/ci.yml
├── docs/
│   └── DECISIONS.md
├── scripts/
│   ├── load-test.ts
│   └── reconnect-test.ts
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts
│   └── src/
│       ├── index.ts          # Bootstrap
│       ├── config.ts         # Env parsing
│       ├── logger.ts         # Pino logger
│       ├── db/               # Pool, migrations, seed
│       ├── auth/             # Routes, middleware, JWT, passwords
│       ├── matches/          # Routes, service, scoreboard (pure)
│       ├── sim/              # Simulator, RNG, players
│       ├── realtime/         # Hub, ring buffer
│       ├── predictions/      # Routes, service, buckets
│       ├── chat/             # Routes, rate limit, moderation
│       ├── ai/               # LLM, commentary, ask, queries, numeric check, summary
│       └── test/             # Unit & contract tests
└── web/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html
    ├── public/
    │   └── manifest.webmanifest
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── api.ts
        ├── ws.ts
        ├── store.ts
        ├── types.ts
        ├── styles/global.css
        └── components/
```

## Walkthrough Answers

### 1. How does a reconnecting fan get missed balls?

The client stores `lastSeq` in `localStorage` (`krikbuzz_last_seq_<matchId>`) and reconnects with `/ws?matchId=demo&since=lastSeq`. The server:
1. Subscribes the socket to live fan-out first and buffers incoming balls
2. Replays all balls with `seq > since` ordered by `seq` from the ring buffer (or DB fallback)
3. Flushes buffered live balls, skipping anything `≤ lastSent`
4. Sends `replay_done` with the latest `lastSeq` and switches to live streaming

The client also dedupes by `seq`, so no ball is missed and none is duplicated. (See `server/src/realtime/hub.ts` and `web/src/ws.ts`.)

### 2. How do you stop the AI inventing stats?

- I never give the LLM raw DB access or let it calculate numbers.
- Queries compute a small verified `facts` object from PostgreSQL scoped to the current match cycle (`server/src/ai/queries.ts`).
- Stat/numeric questions (`current_score`, `top_scorer`, `top_wicket_taker`, `boundaries`, `run_rate`, `target_need`, `partnership`, `win_prob`) return directly from code templates so correctness is guaranteed even when no LLM key is set.
- Any LLM-phrased response passes through `numericCheck` (`server/src/ai/numericCheck.ts`); invented numbers fall back to the verified template.
- Questions outside this live match (e.g. `"Who won IPL 2020?"`) are explicitly refused.
- Ball commentary sees only that single delivery's fields, runs asynchronously after commit, and falls back to a crisp template so it never blocks WebSocket delivery.

### 3. What breaks first at 100,000 fans?

- Single WebSocket instance memory/file-descriptor limits and fan-out bandwidth (~40 MB per ball at 100k clients), plus concurrent DB writes for chat.
- First fixes: horizontal WS nodes behind a load balancer with sticky sessions, Redis pub/sub across instances (G1), Postgres advisory lock so only one node runs the simulator, read replicas for `/balls` history, and Redis-backed rate limiting.
- The simulator is a single writer, so ball writes are not the bottleneck — fan-out and chat bursts are.

## License

MIT