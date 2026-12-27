# Key Decisions and Trade-offs

## Architecture

### Monorepo with npm workspaces
**Decision**: Use npm workspaces for `server` and `web` packages.
**Reason**: Simple, no extra tooling, shared TypeScript config, atomic commits.

### Single container deployment
**Decision**: One Docker container serving API, WebSocket, and static web files.
**Reason**: Simplifies deployment, reduces infrastructure cost, avoids cross-origin issues.

### No Redis in core (Phase 11 only)
**Decision**: Core works without Redis; Redis only for horizontal scaling (G1).
**Reason**: Reduces operational complexity for MVP; single instance handles 50+ WS clients.

## Data Model

### Scoreboard computed from balls (pure function)
**Decision**: Never store separate counters; `computeScoreboard(balls[])` is pure.
**Reason**: Eliminates sync bugs, enables replay, simplifies testing.

### Seq never reused across cycles
**Decision**: `seq` is per-match, strictly increasing forever.
**Reason**: Simplifies reconnection logic; clients only need `since` parameter.

### Cycle-based innings tracking
**Decision**: Each full match = cycle; `cycle` increments on loop.
**Reason**: Clean separation of match iterations; predictions scoped to cycle.

## Real-time

### Ring buffer + DB fallback for replay
**Decision**: In-memory ring buffer (500 balls) with DB fallback.
**Reason**: Sub-millisecond replay for recent balls; DB for older/cold starts.

### Subscribe before query (reconnect algorithm)
**Decision**: Subscribe to live fan-out, then query missed balls, then flush buffer.
**Reason**: Closes race window; no balls lost between query and subscription.

### Backpressure: drop slow clients
**Decision**: If `bufferedAmount > 16KB`, close socket; client reconnects and replays.
**Reason**: Prevents memory blowup; reconnection is cheap with ring buffer.

## AI Features

### Provider-agnostic LLM wrapper
**Decision**: Single `complete()` function supporting Gemini, Groq, OpenRouter.
**Reason**: Easy to swap providers; fallback chain if one fails.

### Grounded Ask with numeric check
**Decision**: Router → SQL → Facts → LLM phrasing → Numeric verification → Template fallback.
**Reason**: Guarantees no hallucinated numbers; explicit refusal for unsupported queries.

### Commentary never blocks ball broadcast
**Decision**: Fire-and-forget with concurrency limit (max 3); template fallback.
**Reason**: Ball feed stays real-time even if LLM is slow/down.

### Local blocklist + LLM moderation
**Decision**: Normalize → blocklist → LLM (2s timeout) → allow on LLM failure.
**Reason**: Fast deterministic blocking; LLM for nuance; graceful degradation.

## Auth & Roles

### Role from DB/JWT only
**Decision**: Never trust `role` from request body; always read from DB via JWT.
**Reason**: Prevents privilege escalation via crafted requests.

### Admin seeded from env
**Decision**: Admin user created/updated on boot from `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
**Reason**: Zero-config admin access; credentials never in code.

## Testing

### Contract tests for every API row
**Decision**: Test file covering all routes, status codes, error shapes.
**Reason**: Ensures API contract compliance; catches breaking changes.

### Unit tests for pure functions
**Decision**: Scoreboard, simulator, buckets, rate limit, moderation, numeric check.
**Reason**: Fast, deterministic, catches logic bugs early.

### Load test in scripts
**Decision**: 50 WS clients, measure latency, assert <1s per ball.
**Reason**: Validates real-time requirement; runs against live URL.

## Trade-offs

| Area | Chosen | Alternative | Trade-off |
|------|--------|-------------|-----------|
| State management | Zustand | Redux, Context | Simpler, less boilerplate |
| Styling | Plain CSS | Tailwind, CSS-in-JS | Zero deps, full control, more verbose |
| AI provider | Multi-provider wrapper | Single provider | Flexibility vs complexity |
| Chat moderation | Blocklist + LLM | LLM only | Speed/reliability vs nuance |
| Reconnection | Ring buffer + DB | DB only | Speed vs memory |
| Deployment | Single container | K8s, serverless | Simplicity vs scale |

## Future Considerations

- **Phase 11 (G1)**: Redis pub/sub for multi-instance WS scaling
- **PWA**: Service worker for offline scorecard
- **Push notifications**: VAPID + web-push for wickets
- **Voice Ask**: Web Speech API integration
- **Read replicas**: For `/balls` history queries at scale