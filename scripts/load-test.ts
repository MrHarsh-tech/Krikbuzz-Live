#!/usr/bin/env node

import { WebSocket } from 'ws';
import { performance } from 'perf_hooks';

const LIVE_URL = process.env.LIVE_URL || 'ws://localhost:8080';
const MATCH_ID = 'demo';
const CLIENT_COUNT = 50;
const TEST_DURATION_MS = 60_000; // 1 minute
const MAX_LATENCY_MS = 1000;

interface ClientStats {
  received: number;
  missed: number;
  latencies: number[];
  lastSeq: number;
  errors: number;
}

const clients: Map<number, { ws: WebSocket; stats: ClientStats }> = new Map();
let startTime = 0;
let ballCount = 0;

function connectClient(id: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${LIVE_URL}/ws?matchId=${MATCH_ID}&since=0`);
    const stats: ClientStats = {
      received: 0,
      missed: 0,
      latencies: [],
      lastSeq: 0,
      errors: 0,
    };

    ws.on('open', () => {
      clients.set(id, { ws, stats });
      resolve();
    });

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message.type === 'ball') {
          const latency = Math.max(0, Date.now() - new Date(message.ts).getTime());

          // Check for gaps BEFORE updating lastSeq
          if (stats.received > 0 && message.seq !== stats.lastSeq + 1) {
            if (message.seq > stats.lastSeq + 1) {
              stats.missed += message.seq - stats.lastSeq - 1;
            }
          }

          stats.received++;
          stats.lastSeq = message.seq;
          stats.latencies.push(latency);
          ballCount++;
        }
      } catch {
        stats.errors++;
      }
    });

    ws.on('error', (err) => {
      stats.errors++;
      console.error(`Client ${id} error:`, err.message);
    });

    ws.on('close', () => {
      clients.delete(id);
    });

    setTimeout(() => reject(new Error('Connection timeout')), 10000);
  });
}

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil(p / 100 * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

async function runLoadTest(): Promise<void> {
  console.log(`Starting load test: ${CLIENT_COUNT} clients for ${TEST_DURATION_MS / 1000}s`);
  console.log(`Target: ${LIVE_URL}`);

  // Connect all clients
  const connectPromises = Array.from({ length: CLIENT_COUNT }, (_, i) => connectClient(i));
  await Promise.all(connectPromises);
  console.log(`All ${CLIENT_COUNT} clients connected`);

  startTime = performance.now();

  // Wait for test duration
  await new Promise(r => setTimeout(r, TEST_DURATION_MS));

  // Collect stats
  let totalReceived = 0;
  let totalMissed = 0;
  let totalErrors = 0;
  const allLatencies: number[] = [];

  for (const [id, { stats }] of clients) {
    totalReceived += stats.received;
    totalMissed += stats.missed;
    totalErrors += stats.errors;
    allLatencies.push(...stats.latencies);

    if (stats.missed > 0) {
      console.warn(`Client ${id}: MISSED ${stats.missed} balls!`);
    }
  }

  // Close all connections
  for (const [, { ws }] of clients) {
    ws.close();
  }

  // Report
  console.log('\n=== LOAD TEST RESULTS ===');
  console.log(`Duration: ${TEST_DURATION_MS / 1000}s`);
  console.log(`Clients: ${CLIENT_COUNT}`);
  console.log(`Total balls received: ${totalReceived}`);
  console.log(`Total missed: ${totalMissed}`);
  console.log(`Total errors: ${totalErrors}`);
  console.log(`Balls per client (avg): ${(totalReceived / CLIENT_COUNT).toFixed(1)}`);

  if (allLatencies.length > 0) {
    console.log('\nLatency (ms):');
    console.log(`  p50: ${percentile(allLatencies, 50).toFixed(1)}`);
    console.log(`  p95: ${percentile(allLatencies, 95).toFixed(1)}`);
    console.log(`  p99: ${percentile(allLatencies, 99).toFixed(1)}`);
    console.log(`  max: ${Math.max(...allLatencies).toFixed(1)}`);

    const maxLatency = Math.max(...allLatencies);
    if (maxLatency > MAX_LATENCY_MS) {
      console.error(`\n❌ FAIL: Max latency ${maxLatency.toFixed(1)}ms exceeds ${MAX_LATENCY_MS}ms`);
      process.exit(1);
    }
  }

  if (totalMissed > 0) {
    console.error(`\n❌ FAIL: ${totalMissed} balls missed across clients`);
    process.exit(1);
  }

  if (totalErrors > 0) {
    console.error(`\n❌ FAIL: ${totalErrors} connection errors`);
    process.exit(1);
  }

  console.log('\n✅ PASS: All balls received within latency threshold, no missed balls');
  process.exit(0);
}

runLoadTest().catch(err => {
  console.error('Load test failed:', err);
  process.exit(1);
});