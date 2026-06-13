export interface SseEvent {
  event: string;
  data: string;
  id?: string;
  retry?: number;
}

export class SseParser {
  private buffer = '';
  private eventType = 'message';
  private dataLines: string[] = [];
  private lastEventId?: string;
  private retry?: number;
  private readonly onEvent: (event: SseEvent) => void;

  constructor(onEvent: (event: SseEvent) => void) {
    this.onEvent = onEvent;
  }

  push(chunk: string | Uint8Array): void {
    const text =
      typeof chunk === 'string' ? chunk : new TextDecoder('utf-8').decode(chunk, { stream: true });
    this.buffer += text;

    let idx: number;
    while ((idx = this.buffer.indexOf('\n')) !== -1) {
      let line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 1);
      if (line.endsWith('\r')) {
        line = line.slice(0, -1);
      }
      this.processLine(line);
    }
  }

  flush(): void {
    if (this.buffer.length > 0) {
      const line = this.buffer.replace(/\r$/, '');
      this.buffer = '';
      this.processLine(line);
    }
    this.dispatchIfReady();
  }

  reset(): void {
    this.buffer = '';
    this.eventType = 'message';
    this.dataLines = [];
    this.lastEventId = undefined;
    this.retry = undefined;
  }

  private processLine(line: string): void {
    if (line === '') {
      this.dispatchIfReady();
      return;
    }

    if (line.startsWith(':')) {
      return; // SSE comment / keep-alive
    }

    const colonIdx = line.indexOf(':');
    let field: string;
    let value: string;
    if (colonIdx === -1) {
      field = line;
      value = '';
    } else {
      field = line.slice(0, colonIdx);
      value = line.slice(colonIdx + 1);
      if (value.startsWith(' ')) {
        value = value.slice(1);
      }
    }

    switch (field) {
      case 'event':
        this.eventType = value || 'message';
        break;
      case 'data':
        this.dataLines.push(value);
        break;
      case 'id':
        if (!value.includes('\0')) {
          this.lastEventId = value;
        }
        break;
      case 'retry': {
        const parsed = Number.parseInt(value, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          this.retry = parsed;
        }
        break;
      }
      default:
        break;
    }
  }

  private dispatchIfReady(): void {
    if (this.dataLines.length === 0) {
      this.eventType = 'message';
      return;
    }
    const event: SseEvent = {
      event: this.eventType || 'message',
      data: this.dataLines.join('\n'),
    };
    if (this.lastEventId !== undefined) {
      event.id = this.lastEventId;
    }
    if (this.retry !== undefined) {
      event.retry = this.retry;
    }

    this.eventType = 'message';
    this.dataLines = [];
    this.retry = undefined;
    this.onEvent(event);
  }
}
