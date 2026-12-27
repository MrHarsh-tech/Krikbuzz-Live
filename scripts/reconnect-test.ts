#!/usr/bin/env node

import { WebSocket } from 'ws';

const LIVE_URL = process.env.LIVE_URL || 'ws://localhost:8080';
const MATCH_ID = 'demo';
const INITIAL_BALLS = 3;
const RECONNECT_DELAY_MS = 10_000;

interface TestResult {
  success: boolean;
  receivedSeqs: number[];
  expectedSeqs: number[];
  gaps: number[];
  duplicates: number[];
}

function connectAndReceive(since: number, ballCount: number): Promise<TestResult> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${LIVE_URL}/ws?matchId=${MATCH_ID}&since=${since}`);
    const receivedSeqs: number[] = [];
    let resolved = false;

    const cleanup = () => {
      ws.removeAllListeners();
      if (!resolved) {
        resolved = true;
        resolve({
          success: false,
          receivedSeqs,
          expectedSeqs: [],
          gaps: [],
          duplicates: [],
        });
      }
    };

    ws.on('open', () => {
      console.log(`Connected with since=${since}`);
    });

    ws.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message.type === 'ball') {
          receivedSeqs.push(message.seq);
          console.log(`Received ball seq=${message.seq}`);

          if (receivedSeqs.length >= ballCount) {
            ws.close();
          }
        } else if (message.type === 'replay_done') {
          console.log(`Replay done, lastSeq=${message.lastSeq}`);
        }
      } catch (err) {
        console.error('Parse error:', err);
      }
    });

    ws.on('close', (code, reason) => {
      console.log(`Connection closed: ${code} ${reason}`);
      if (!resolved) {
        cleanup();
      }
    });

    ws.on('error', (err) => {
      console.error('WS error:', err.message);
      cleanup();
    });

    // Timeout
    setTimeout(cleanup, 30000);
  });
}

function analyzeSequences(received: number[], expectedStart: number, count: number): TestResult {
  const expected = Array.from({ length: count }, (_, i) => expectedStart + i + 1);
  const gaps: number[] = [];
  const duplicates: number[] = [];

  // Check for duplicates
  const seen = new Set<number>();
  for (const seq of received) {
    if (seen.has(seq)) {
      duplicates.push(seq);
    }
    seen.add(seq);
  }

  // Check for gaps
  for (let i = 1; i < received.length; i++) {
    const diff = received[i] - received[i - 1];
    if (diff > 1) {
      for (let g = 1; g < diff; g++) {
        gaps.push(received[i - 1] + g);
      }
    }
  }

  // Check missing expected
  for (const exp of expected) {
    if (!seen.has(exp)) {
      gaps.push(exp);
    }
  }

  const success = gaps.length === 0 && duplicates.length === 0;

  return {
    success,
    receivedSeqs: received,
    expectedSeqs: expected,
    gaps,
    duplicates,
  };
}

async function runReconnectTest(): Promise<void> {
  console.log('=== RECONNECT TEST ===');
  console.log(`Target: ${LIVE_URL}`);
  console.log(`Match: ${MATCH_ID}`);

  // Phase 1: Connect and receive initial balls
  console.log(`\nPhase 1: Receiving first ${INITIAL_BALLS} balls...`);
  const result1 = await connectAndReceive(0, INITIAL_BALLS);

  if (result1.receivedSeqs.length < INITIAL_BALLS) {
    console.error(`❌ FAIL: Only received ${result1.receivedSeqs.length} balls, expected ${INITIAL_BALLS}`);
    process.exit(1);
  }

  const lastSeq = result1.receivedSeqs[result1.receivedSeqs.length - 1];
  console.log(`Last seq received: ${lastSeq}`);

  // Phase 2: Wait and reconnect
  console.log(`\nPhase 2: Waiting ${RECONNECT_DELAY_MS / 1000}s before reconnect...`);
  await new Promise(r => setTimeout(r, RECONNECT_DELAY_MS));

  console.log(`\nPhase 3: Reconnecting with since=${lastSeq}...`);
  const result2 = await connectAndReceive(lastSeq, 5); // Expect at least 5 more balls

  // Analyze
  const allReceived = [...result1.receivedSeqs, ...result2.receivedSeqs];
  const analysis = analyzeSequences(allReceived, 0, allReceived.length);

  console.log('\n=== RESULTS ===');
  console.log(`Total balls received: ${allReceived.length}`);
  console.log(`Sequence range: ${allReceived[0]} to ${allReceived[allReceived.length - 1]}`);
  console.log(`Gaps: ${analysis.gaps.length > 0 ? analysis.gaps.join(', ') : 'NONE'}`);
  console.log(`Duplicates: ${analysis.duplicates.length > 0 ? analysis.duplicates.join(', ') : 'NONE'}`);

  if (analysis.success) {
    console.log('\n✅ PASS: Contiguous sequences, no gaps, no duplicates');
    process.exit(0);
  } else {
    console.error('\n❌ FAIL: Sequence integrity violated');
    if (analysis.gaps.length > 0) {
      console.error(`  Missing sequences: ${analysis.gaps.slice(0, 10).join(', ')}${analysis.gaps.length > 10 ? '...' : ''}`);
    }
    if (analysis.duplicates.length > 0) {
      console.error(`  Duplicate sequences: ${analysis.duplicates.join(', ')}`);
    }
    process.exit(1);
  }
}

runReconnectTest().catch(err => {
  console.error('Reconnect test failed:', err);
  process.exit(1);
});