#!/usr/bin/env node
/**
 * Full live contract verification script for Krikbuzz Live.
 * Tests: health, auth, matches, balls?since, 10s WS reconnect (no gaps/dupes),
 * predictions, leaderboard (no Unknown), chat 429 & 422 (not broadcast),
 * all 5 Ask chips + IPL 2020 refusal, simulate RBAC, and 10x parallel simulate.
 */
import WebSocket from 'ws';
import { config as loadDotenv } from 'dotenv';

loadDotenv();

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';
const WS_URL = BASE_URL.replace(/^http/, 'ws');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.test';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-me-local-admin';

interface Result {
  id: string;
  label: string;
  pass: boolean;
  detail?: string;
}

const results: Result[] = [];

function record(id: string, label: string, pass: boolean, detail?: string) {
  results.push({ id, label, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} [${id}] ${label}${detail ? ` — ${detail}` : ''}`);
}

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function run() {
  console.log(`\nRunning Krikbuzz FULL contract check against ${BASE_URL}\n`);

  // 1. Health
  const health = await api('/api/health');
  record('1', 'GET /api/health -> 200 {status:"ok"}', health.status === 200 && health.body.status === 'ok', JSON.stringify(health.body));

  // 2. Auth signup + login
  const testEmail = `contract_${Date.now()}@krikbuzz.test`;
  const testName = 'Contract Tester';
  const signup = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: testEmail, password: 'password123', name: testName, role: 'admin' }),
  });
  const fanToken = signup.body.token as string;
  record(
    '2a',
    'POST /auth/signup ignores role & keeps name',
    signup.status === 201 && signup.body.user?.role === 'fan' && signup.body.user?.name === testName,
    `status=${signup.status} name="${signup.body.user?.name}" role=${signup.body.user?.role}`
  );

  const login = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: testEmail, password: 'password123' }),
  });
  record('2b', 'POST /auth/login returns token & user', login.status === 200 && Boolean(login.body.token), `status=${login.status}`);

  // 3. Matches
  const matches = await api('/api/matches');
  const demo = (matches.body.matches || []).find((m: any) => m.id === 'demo');
  record('3', 'GET /api/matches includes demo', matches.status === 200 && Boolean(demo), `status=${demo?.status}`);

  // 4. Balls?since
  const balls0 = await api('/api/matches/demo/balls?since=0');
  const list0 = (balls0.body.balls || []) as any[];
  const sortedAsc = list0.every((b, i) => i === 0 || b.seq > list0[i - 1].seq);
  const sample = list0[list0.length - 1];
  const reqFields = ['seq', 'innings', 'over', 'ball', 'runs', 'wicket', 'extraType', 'batter', 'bowler', 'commentary'];
  const missing = sample ? reqFields.filter((f) => !(f in sample)) : reqFields;
  record('4a', 'GET /balls?since=0 sorted asc + required fields', balls0.status === 200 && sortedAsc && missing.length === 0, `count=${list0.length} missing=${missing.join(',') || 'none'}`);

  const sinceSeq = list0.length > 5 ? list0[list0.length - 6].seq : 0;
  const ballsSince = await api(`/api/matches/demo/balls?since=${sinceSeq}`);
  const listSince = (ballsSince.body.balls || []) as any[];
  record('4b', `GET /balls?since=${sinceSeq} returns only seq > ${sinceSeq}`, ballsSince.status === 200 && listSince.every((b) => b.seq > sinceSeq), `returned=${listSince.length}`);

  // 5. WS 10-SECOND RECONNECT TEST (no gaps, no duplicates, missed before live)
  console.log('\n[5] Starting 10-second WS disconnect/reconnect check...');
  const firstSeq = await new Promise<number>((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${list0[list0.length - 1]?.seq ?? 0}`);
    const t = setTimeout(() => { ws.close(); reject(new Error('No initial live ball')); }, 10_000);
    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'ball') {
        clearTimeout(t);
        ws.close();
        resolve(m.seq);
      }
    });
  });

  await new Promise((r) => setTimeout(r, 10_000));

  const reconnectResult = await new Promise<{ ok: boolean; detail: string }>((resolve) => {
    const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${firstSeq}`);
    const replayed: number[] = [];
    const live: number[] = [];
    let replayDone = false;

    const timer = setTimeout(() => {
      ws.close();
      const all = [...replayed, ...live];
      const unique = new Set(all).size === all.length;
      const contiguous = all.every((s, i) => i === 0 || s === all[i - 1] + 1);
      resolve({
        ok: replayDone && replayed.length >= 2 && unique && contiguous,
        detail: `replayed=[${replayed.join(',')}] live=[${live.join(',')}] unique=${unique} contiguous=${contiguous}`,
      });
    }, 5500);

    ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === 'replay_done') {
        replayDone = true;
      } else if (m.type === 'ball') {
        if (!replayDone) replayed.push(m.seq);
        else live.push(m.seq);
        if (replayDone && live.length >= 1) {
          clearTimeout(timer);
          ws.close();
          const all = [...replayed, ...live];
          const unique = new Set(all).size === all.length;
          const contiguous = all.every((s, i) => i === 0 || s === all[i - 1] + 1);
          resolve({
            ok: replayed.length >= 2 && all[0] === firstSeq + 1 && unique && contiguous,
            detail: `since=${firstSeq} replayed=[${replayed.join(',')}] live=[${live.join(',')}] unique=${unique} contiguous=${contiguous}`,
          });
        }
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, detail: err.message });
    });
  });
  record('5', 'WS 10s disconnect + reconnect (ordered, 0 gaps, 0 dupes)', reconnectResult.ok, reconnectResult.detail);

  // 6. Predictions
  const freshBalls = (await api('/api/matches/demo/balls?since=0')).body.balls as any[];
  const latestBall = freshBalls[freshBalls.length - 1];
  const predUnauth = await api('/api/matches/demo/predictions', {
    method: 'POST',
    body: JSON.stringify({ innings: 1, over: 0, bucket: '0-5' }),
  });
  const predBad = await api('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: 1, over: 0, bucket: '99+' }),
  });
  const predLocked = await api('/api/matches/demo/predictions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ innings: latestBall.innings, over: latestBall.over, bucket: '0-5' }),
  });
  record('6a', 'POST /predictions unauth=401, invalid=400, locked=403/409', predUnauth.status === 401 && predBad.status === 400 && (predLocked.status === 403 || predLocked.status === 409), `unauth=${predUnauth.status} invalid=${predBad.status} locked=${predLocked.status}`);

  const openOver = latestBall.over + 1;
  if (openOver < (demo?.overs_per_innings ?? 5)) {
    const p1 = await api('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: latestBall.innings, over: openOver, bucket: '6-10' }),
    });
    const p2 = await api('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: latestBall.innings, over: openOver, bucket: '0-5' }),
    });
    record('6b', 'POST /predictions duplicate -> 409', p1.status === 201 && p2.status === 409, `first=${p1.status} second=${p2.status}`);
  } else {
    record('6b', 'POST /predictions duplicate (skipped final over)', true, `openOver=${openOver}`);
  }

  // 7. Leaderboard
  const lb = await api('/api/matches/demo/leaderboard');
  const entries = (lb.body.leaderboard || []) as any[];
  const desc = entries.every((e, i) => i === 0 || e.points <= entries[i - 1].points);
  const noUnknown = entries.every((e) => e.name && e.name !== 'Unknown');
  record('7', 'GET /leaderboard sorted desc, no Unknown names', lb.status === 200 && desc && noUnknown, `count=${entries.length} top=${entries[0]?.name}:${entries[0]?.points}`);

  // 8. Chat rate limit (6 in 10s -> 429) + abuse 422 NOT broadcast on WS
  const chatStatuses: number[] = [];
  for (let i = 1; i <= 6; i++) {
    const r = await api('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Verify msg ${i}` }),
    });
    chatStatuses.push(r.status);
  }
  record('8a', 'POST /chat 6 messages in 10s -> 429 on 6th', chatStatuses.slice(0, 5).every((s) => s === 201) && chatStatuses[5] === 429, `statuses=${chatStatuses.join(',')}`);

  const modUser = await api('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email: `mod_${Date.now()}@krikbuzz.test`, password: 'password123', name: 'Mod User' }),
  });
  let abusiveBroadcasted = false;
  const chatListener = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${latestBall.seq}`);
  await new Promise<void>((resolve) => {
    chatListener.once('open', () => resolve());
  });
  chatListener.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === 'chat' && typeof m.text === 'string' && m.text.includes('fuck')) {
      abusiveBroadcasted = true;
    }
  });
  const abuseRes = await api('/api/matches/demo/chat', {
    method: 'POST',
    headers: { Authorization: `Bearer ${modUser.body.token}` },
    body: JSON.stringify({ text: 'This is fuck terrible' }),
  });
  await new Promise((r) => setTimeout(r, 800));
  chatListener.close();
  record('8b', 'POST /chat abuse -> 422 & NOT broadcast on WS', abuseRes.status === 422 && !abusiveBroadcasted, `status=${abuseRes.status} broadcasted=${abusiveBroadcasted}`);

  // 9. Ask all 5 chips + IPL 2020 refusal
  const askChips = [
    { q: 'What is the current score?', check: (a: string) => /\d+\/\d+/.test(a) },
    { q: 'Who is the top scorer?', check: (a: string) => /Top scorer:|don't have/i.test(a) },
    { q: 'Who has the most wickets?', check: (a: string) => /wicket|don't have/i.test(a) },
    { q: 'How many boundaries so far?', check: (a: string) => /four|six/i.test(a) },
    { q: 'Who will win?', check: (a: string) => /estimate/i.test(a) && /%/.test(a) },
    { q: 'Who won IPL 2020?', check: (a: string) => /only answer|can't answer/i.test(a) },
  ];
  for (let i = 0; i < askChips.length; i++) {
    const item = askChips[i];
    const r = await api('/api/matches/demo/ask', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ question: item.q }),
    });
    const ans = String(r.body.answer || '');
    record(`9${String.fromCharCode(97 + i)}`, `Ask: "${item.q}"`, r.status === 200 && item.check(ans), `"${ans}"`);
  }

  // 10. Simulate RBAC + 10x parallel admin /simulate (zero 23505, unique increasing seq, no gaps)
  const simFan = await api('/api/matches/demo/simulate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ balls: 1 }),
  });
  record('10a', 'POST /simulate fan token -> 403', simFan.status === 403, `status=${simFan.status}`);

  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  const adminToken = adminLogin.body.token as string;

  const beforeSeq = ((await api('/api/matches/demo/balls?since=0')).body.balls as any[]).at(-1)?.seq ?? 0;
  const simWsSeqs: number[] = [];
  const simWs = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${beforeSeq}`);
  await new Promise<void>((resolve) => simWs.once('open', () => resolve()));
  simWs.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === 'ball' && m.seq > beforeSeq) simWsSeqs.push(m.seq);
  });

  const parallelResults = await Promise.all(
    Array.from({ length: 10 }, () =>
      api('/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ balls: 1 }),
      })
    )
  );
  await new Promise((r) => setTimeout(r, 800));
  simWs.close();

  const all200 = parallelResults.every((r) => r.status === 200 && r.body.ok === true);
  const lastSeqs = parallelResults.map((r) => r.body.lastSeq as number).sort((a, b) => a - b);
  const uniqueWs = new Set(simWsSeqs).size === simWsSeqs.length;
  const contiguousWs = simWsSeqs.every((s, i) => i === 0 || s === simWsSeqs[i - 1] + 1);
  record(
    '10b',
    '10x parallel POST /simulate (unique, increasing, 0 gaps, 0 23505)',
    all200 && simWsSeqs.length >= 10 && uniqueWs && contiguousWs,
    `statuses=${parallelResults.map((r) => r.status).join(',')} wsSeqs=[${simWsSeqs.join(',')}] lastSeqs=[${lastSeqs.join(',')}] unique=${uniqueWs} contiguous=${contiguousWs}`
  );

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nSummary: ${passed}/${results.length} checks passed.\n`);
  if (passed < results.length) process.exit(1);
}

run().catch((err) => {
  console.error('Contract check crashed:', err);
  process.exit(1);
});
