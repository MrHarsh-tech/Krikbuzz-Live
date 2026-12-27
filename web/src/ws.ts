import type { WSMessage } from './types.js';
import { normalizeBall } from './api.js';

type MessageHandler = (message: WSMessage) => void;

export class WSClient {
  private ws: WebSocket | null = null;
  private matchId: string;
  private lastSeq: number;
  private handlers: Set<MessageHandler> = new Set();
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private baseDelay = 1000;
  private maxDelay = 30000;
  private status: 'connecting' | 'live' | 'reconnecting' | 'offline' = 'offline';
  private statusHandlers: Set<(status: string) => void> = new Set();
  private shouldReconnect = true;
  private seenSeqs = new Set<number>();

  constructor(matchId: string, lastSeq = 0) {
    this.matchId = matchId;
    const stored = Number(localStorage.getItem(`krikbuzz_last_seq_${matchId}`) || 0);
    this.lastSeq = Math.max(lastSeq, Number.isFinite(stored) ? stored : 0);
  }

  connect(): void {
    if (this.ws?.readyState === WebSocket.OPEN) return;

    this.shouldReconnect = true;
    this.setStatus('connecting');

    const wsUrl = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws?matchId=${this.matchId}&since=${this.lastSeq}`;

    try {
      this.ws = new WebSocket(wsUrl);
      this.setupEventHandlers();
    } catch (err) {
      console.error('WebSocket connection error:', err);
      this.scheduleReconnect();
    }
  }

  private setupEventHandlers(): void {
    if (!this.ws) return;

    this.ws.onopen = () => {
      console.log('WS connected');
      this.reconnectAttempts = 0;
      this.setStatus('live');
    };

    this.ws.onmessage = (event) => {
      try {
        const message: WSMessage = JSON.parse(event.data);
        this.handleMessage(message);
      } catch (err) {
        console.error('Failed to parse WS message:', err);
      }
    };

    this.ws.onclose = (event) => {
      console.log('WS closed:', event.code, event.reason);
      if (this.shouldReconnect) {
        this.setStatus('reconnecting');
        this.scheduleReconnect();
      } else {
        this.setStatus('offline');
      }
    };

    this.ws.onerror = (err) => {
      console.error('WS error:', err);
    };
  }

  private handleMessage(message: WSMessage): void {
    if (message.type === 'ball') {
      const normalized = normalizeBall(message);
      // Dedupe by seq
      if (this.seenSeqs.has(normalized.seq)) return;
      this.seenSeqs.add(normalized.seq);
      if (normalized.seq > this.lastSeq) {
        this.lastSeq = normalized.seq;
        localStorage.setItem(`krikbuzz_last_seq_${this.matchId}`, String(this.lastSeq));
      }
      message = normalized;
    } else if (message.type === 'replay_done') {
      if (message.lastSeq > this.lastSeq) {
        this.lastSeq = message.lastSeq;
        localStorage.setItem(`krikbuzz_last_seq_${this.matchId}`, String(this.lastSeq));
      }
    } else if (message.type === 'resync') {
      // Server says our since is invalid, refetch everything
      this.lastSeq = 0;
      localStorage.removeItem(`krikbuzz_last_seq_${this.matchId}`);
      this.seenSeqs.clear();
      this.connect();
      return;
    }

    // Notify handlers
    for (const handler of this.handlers) {
      try {
        handler(message);
      } catch (err) {
        console.error('Handler error:', err);
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('Max reconnect attempts reached');
      this.setStatus('offline');
      return;
    }

    const delay = Math.min(
      this.baseDelay * Math.pow(2, this.reconnectAttempts) + Math.random() * 1000,
      this.maxDelay
    );

    this.reconnectAttempts++;
    setTimeout(() => {
      if (this.shouldReconnect) {
        this.connect();
      }
    }, delay);
  }

  private setStatus(status: 'connecting' | 'live' | 'reconnecting' | 'offline'): void {
    this.status = status;
    for (const handler of this.statusHandlers) {
      handler(status);
    }
  }

  onMessage(handler: MessageHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  onStatusChange(handler: (status: string) => void): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  getStatus(): string {
    return this.status;
  }

  getLastSeq(): number {
    return this.lastSeq;
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    this.setStatus('offline');
  }

  setMatchId(matchId: string): void {
    this.matchId = matchId;
    this.lastSeq = 0;
    this.seenSeqs.clear();
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.disconnect();
    }
    this.connect();
  }
}