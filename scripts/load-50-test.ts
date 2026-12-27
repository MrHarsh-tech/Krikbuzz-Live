#!/usr/bin/env node
/**
 * 50-client real-time WebSocket latency test.
 * Opens 50 concurrent WS clients, waits for the next 3 live balls,
 * reports min/p50/p95/max latency + missed/duplicates, and closes cleanly.
 */
import WebSocket from 'ws';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';
const WS_URL = BASE_URL.replace(/^http/, 'ws');
const CLIENT_COUNT = 50;
const TARGET_BALLS = 3;
const MAX_LATENCY_MS = 1000;

interface ClientResult {
  id: number;
  seqs: number[];
  latencies: number[];
  duplicates: number;
  errors: number;
}

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

async function run() {
  // Fetch current max seq so all 50 clients start cleanly at live edge
  const res = await fetch(`${BASE_URL}/api/matches/demo/balls?since=0`);
  const data = (await res.json()) as { balls: Array<{ seq: number }> };
  const startSeq = data.balls.length > 0 ? data.balls[data.balls.length - 1].seq : 0;

  console.log(`\n50-client WS test against ${WS_URL}/ws?matchId=demo&since=${startSeq}`);
  console.log(`Waiting for next ${TARGET_BALLS} live balls across ${CLIENT_COUNT} clients...\n`);

  const sockets: WebSocket[] = [];
  const results: ClientResult[] = [];
  let completedClients = 0;

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timeout waiting for ${TARGET_BALLS} balls across ${CLIENT_COUNT} clients (completed=${completedClients})`));
    }, 25_000);

    for (let i = 0; i < CLIENT_COUNT; i++) {
      const stats: ClientResult = { id: i, seqs: [], latencies: [], duplicates: 0, errors: 0 };
      results.push(stats);
      const seen = new Set<number>();
      let replayDone = false;

      const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${startSeq}`);
      sockets.push(ws);

      ws.on('message', (raw) => {
        const recvMs = Date.now();
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'replay_done') {
            replayDone = true;
            return;
          }
          if (msg.type === 'ball') {
            if (!replayDone && msg.seq <= startSeq) return;
            if (seen.has(msg.seq)) {
              stats.duplicates++;
              return;
            }
            seen.add(msg.seq);
            const ballMs = new Date(msg.ts).getTime();
            const latency = recvMs - ballMs;
            stats.seqs.push(msg.seq);
            stats.latencies.push(latency);

            if (stats.seqs.length === TARGET_BALLS) {
              completedClients++;
              if (completedClients === CLIENT_COUNT) {
                clearTimeout(timeout);
                resolve();
              }
            }
          }
        } catch {
          stats.errors++;
        }
      });

      ws.on('error', () => {
        stats.errors++;
      });
    }
  });

  // Close all 50 sockets cleanly
  await Promise.all(
    sockets.map(
      (ws) =>
        new Promise<void>((resolve) => {
          if (ws.readyState === WebSocket.CLOSED) return resolve();
          ws.once('close', () => resolve());
          ws.close(1000, 'test done');
          setTimeout(resolve, 1000);
        })
    )
  );

  // Verify every client received the exact same strictly increasing sequence set
  const refSeqs = results[0].seqs;
  let totalGaps = 0;
  let totalDuplicates = 0;
  let totalErrors = 0;
  let mismatches = 0;
  const allLatencies: number[] = [];

  for (const r of results) {
    totalDuplicates += r.duplicates;
    totalErrors += r.errors;
    allLatencies.push(...r.latencies);
    for (let i = 1; i < r.seqs.length; i++) {
      if (r.seqs[i] !== r.seqs[i - 1] + 1) totalGaps += Math.max(0, r.seqs[i] - r.seqs[i - 1] - 1);
    }
    if (r.seqs.join(',') !== refSeqs.join(',')) mismatches++;
  }

  const min = Math.min(...allLatencies);
  const p50 = percentile(allLatencies, 50);
  const p95 = percentile(allLatencies, 95);
  const max = Math.max(...allLatencies);

  console.log('=== 50-CLIENT WS TEST RESULTS ===');
  console.log(`Clients connected & closed: ${CLIENT_COUNT}/${CLIENT_COUNT}`);
  console.log(`Target balls per client:    ${TARGET_BALLS}`);
  console.log(`Total ball deliveries:      ${allLatencies.length}/${CLIENT_COUNT * TARGET_BALLS}`);
  console.log(`Reference seqs:             ${refSeqs.join(', ')}`);
  console.log(`Client seq mismatches:      ${mismatches}`);
  console.log(`Sequence gaps:              ${totalGaps}`);
  console.log(`Duplicate balls:            ${totalDuplicates}`);
  console.log(`Errors:                     ${totalErrors}`);
  console.log(`Latency (ms):               min=${min}  p50=${p50}  p95=${p95}  max=${max}`);

  const ok =
    mismatches === 0 &&
    totalGaps === 0 &&
    totalDuplicates === 0 &&
    totalErrors === 0 &&
    max < MAX_LATENCY_MS;

  console.log(ok ? `\nPASS: max latency ${max}ms < ${MAX_LATENCY_MS}ms, 0 gaps, 0 duplicates.\n` : `\nFAIL: threshold or integrity violated.\n`);
  if (!ok) process.exit(1);
}

run().catch((err) => {
  console.error('50-client test failed:', err);
  process.exit(1);
});
