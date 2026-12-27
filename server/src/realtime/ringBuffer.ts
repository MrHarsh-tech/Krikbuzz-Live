export class RingBuffer {
  private buffer: any[] = [];
  private capacity: number;
  private startSeq: number | null = null;
  private endSeq: number | null = null;

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  add(item: any): void {
    const seq = item.seq;
    if (typeof seq !== 'number') return;

    this.buffer.push(item);
    if (this.buffer.length > this.capacity) {
      this.buffer.shift();
    }

    if (this.startSeq === null || seq < this.startSeq) {
      this.startSeq = seq;
    }
    this.endSeq = seq;
  }

  after(since: number): any[] {
    if (this.startSeq === null) return [];
    if (since >= (this.endSeq || 0)) return [];

    const startIndex = this.buffer.findIndex(item => item.seq > since);
    if (startIndex === -1) return [];

    return this.buffer.slice(startIndex);
  }

  covers(seq: number): boolean {
    if (this.startSeq === null) return false;
    return seq >= this.startSeq && seq <= (this.endSeq || 0);
  }

  getLatest(): any | null {
    return this.buffer[this.buffer.length - 1] || null;
  }

  size(): number {
    return this.buffer.length;
  }

  clear(): void {
    this.buffer = [];
    this.startSeq = null;
    this.endSeq = null;
  }
}