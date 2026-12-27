import { WebSocket, WebSocketServer } from 'ws';
import { IncomingMessage } from 'http';
import { parse } from 'url';
import { logger } from '../logger.js';
import { getPool } from '../db/pool.js';
import { RingBuffer } from './ringBuffer.js';
import { serializeBallRow } from '../matches/serialize.js';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  since: number;
  buffering: boolean;
  buffer: any[];
  lastSent: number;
}

export class RealtimeHub {
  private wss: WebSocketServer;
  private clients: Map<string, Set<ClientState>> = new Map();
  private ringBuffers: Map<string, RingBuffer> = new Map();
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  constructor(server: any) {
    this.wss = new WebSocketServer({ noServer: true });
    this.setupServer(server);
    this.startHeartbeat();
  }

  private setupServer(server: any): void {
    server.on('upgrade', (request: IncomingMessage, socket: any, head: Buffer) => {
      const { pathname, query } = parse(request.url || '', true);
      if (pathname === '/ws') {
        this.wss.handleUpgrade(request, socket, head, (ws) => {
          this.wss.emit('connection', ws, request, query);
        });
      } else {
        socket.destroy();
      }
    });

    this.wss.on('connection', (ws: WebSocket, request: IncomingMessage, query: any) => {
      this.handleConnection(ws, query);
    });
  }

  private handleConnection(ws: WebSocket, query: any): void {
    const matchId = query.matchId as string;
    const rawSince = parseInt(query.since as string, 10);
    const since = Number.isFinite(rawSince) && rawSince >= 0 ? rawSince : 0;

    if (!matchId) {
      ws.close(4000, 'matchId required');
      return;
    }

    (ws as any).isAlive = true;

    const state: ClientState = {
      ws,
      matchId,
      since,
      buffering: true,
      buffer: [],
      lastSent: since,
    };

    // Add to match clients
    if (!this.clients.has(matchId)) {
      this.clients.set(matchId, new Set());
    }
    this.clients.get(matchId)!.add(state);

    // Ensure ring buffer exists
    if (!this.ringBuffers.has(matchId)) {
      this.ringBuffers.set(matchId, new RingBuffer(500));
    }

    logger.debug({ matchId, since, totalClients: this.getClientCount(matchId) }, 'WS client connected');

    // Subscribe to live fan-out first (step 2 of reconnect algorithm)
    // The live handler will buffer if state.buffering is true
    // We'll handle this in broadcast()

    // Step 3: Get missed balls from ring buffer or DB
    this.replayMissedBalls(state).catch(err => {
      logger.error({ err, matchId }, 'Error replaying missed balls');
      ws.close(1011, 'Replay failed');
    });

    ws.on('close', () => this.handleDisconnect(state));
    ws.on('error', (err) => {
      logger.debug({ err }, 'WS error');
    });

    // Handle pong for heartbeat
    ws.on('pong', () => {
      (ws as any).isAlive = true;
    });
  }

  private async replayMissedBalls(state: ClientState): Promise<void> {
    const ringBuffer = this.ringBuffers.get(state.matchId)!;
    let missed: any[] = [];

    if (ringBuffer.covers(state.since + 1)) {
      missed = ringBuffer.after(state.since);
    } else {
      // Fetch from DB
      const pool = getPool();
      const { rows: maxRows } = await pool.query(
        'SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1',
        [state.matchId]
      );
      const maxSeq = Number(maxRows[0]?.max_seq ?? 0);

      if (state.since > maxSeq) {
        state.buffering = false;
        this.sendJson(state.ws, JSON.stringify({ type: 'resync' }));
        return;
      }

      const { rows } = await pool.query(
        `SELECT * FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq ASC`,
        [state.matchId, state.since]
      );
      missed = rows.map(row => serializeBallRow(row));
    }

    // Step 4: Send missed balls in order
    for (const ball of missed) {
      this.sendBallIfNew(state, ball, JSON.stringify(ball));
    }

    // Step 5: Flush buffered messages (balls deduped by seq, non-balls forwarded)
    const bufferedBalls = state.buffer
      .filter(m => m.type === 'ball')
      .sort((a, b) => a.seq - b.seq);
    const bufferedEvents = state.buffer.filter(m => m.type !== 'ball');
    state.buffer = [];

    for (const ball of bufferedBalls) {
      this.sendBallIfNew(state, ball, JSON.stringify(ball));
    }
    for (const event of bufferedEvents) {
      this.sendJson(state.ws, JSON.stringify(event));
    }

    // Step 6: Done buffering
    state.buffering = false;

    // Step 7: Send replay_done
    this.sendJson(state.ws, JSON.stringify({ type: 'replay_done', lastSeq: state.lastSent }));
  }

  private sendBallIfNew(state: ClientState, ball: any, json: string): void {
    if (ball.seq > state.lastSent) {
      this.sendJson(state.ws, json);
      state.lastSent = ball.seq;
    }
  }

  private handleDisconnect(state: ClientState): void {
    const matchClients = this.clients.get(state.matchId);
    if (matchClients) {
      matchClients.delete(state);
      if (matchClients.size === 0) {
        this.clients.delete(state.matchId);
        // Keep ring buffer for a while in case clients reconnect
      }
    }
    logger.debug({ matchId: state.matchId, totalClients: this.getClientCount(state.matchId) }, 'WS client disconnected');
  }

  broadcast(matchId: string, message: any): void {
    // Always add balls to ring buffer so reconnects get fast replay even when nobody is connected
    if (message.type === 'ball') {
      if (!this.ringBuffers.has(matchId)) {
        this.ringBuffers.set(matchId, new RingBuffer(500));
      }
      this.ringBuffers.get(matchId)!.add(message);
    }

    const matchClients = this.clients.get(matchId);
    if (!matchClients || matchClients.size === 0) return;

    const json = JSON.stringify(message);
    const isBall = message.type === 'ball';

    for (const state of matchClients) {
      if (state.ws.readyState !== WebSocket.OPEN) continue;

      if (state.buffering) {
        state.buffer.push(message);
      } else if (isBall) {
        this.sendBallIfNew(state, message, json);
      } else {
        this.sendJson(state.ws, json);
      }
    }
  }

  private sendJson(ws: WebSocket, json: string): void {
    if (ws.readyState !== WebSocket.OPEN) return;

    // Backpressure check
    const threshold = 16 * 1024; // 16KB
    if ((ws as any).bufferedAmount > threshold) {
      logger.warn({ bufferedAmount: (ws as any).bufferedAmount }, 'Client backpressure, will reconnect');
      ws.close(1011, 'Backpressure');
      return;
    }

    ws.send(json);
  }

  private startHeartbeat(): void {
    this.pingInterval = setInterval(() => {
      for (const [matchId, clients] of this.clients) {
        for (const state of clients) {
          if (state.ws.readyState !== WebSocket.OPEN) continue;

          if ((state.ws as any).isAlive === false) {
            state.ws.terminate();
            continue;
          }

          (state.ws as any).isAlive = false;
          state.ws.ping();
        }
      }
    }, 15000);
  }

  getClientCount(matchId: string): number {
    return this.clients.get(matchId)?.size || 0;
  }

  getTotalClients(): number {
    let count = 0;
    for (const clients of this.clients.values()) {
      count += clients.size;
    }
    return count;
  }

  shutdown(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
    }
    this.wss.close();
  }
}