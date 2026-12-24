import { DurableObject } from 'cloudflare:workers';
import { WS_PROTOCOL } from '../shared/protocol';
import { hashToken, randomHex } from './tokens';

const KEEP_MS = 12 * 60 * 60 * 1000;

/**
 * One waiting TV (NFR-UX-13). Its name is in the QR code, so anyone may read it.
 * The TV proves itself with a separate secret and gets its room token only over its own socket.
 */
export class Pairing extends DurableObject<Env> {
  async init(): Promise<{ secret: string }> {
    const secret = randomHex(16);
    await this.ctx.storage.put('secret', await hashToken(secret));
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return { secret };
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const secret = (request.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((x) => x.trim()).find((x) => /^[0-9a-f]{32}$/.test(x)) ?? '';
    const want = await this.ctx.storage.get<string>('secret');
    if (!want || (await hashToken(secret)) !== want) return new Response('Bad secret', { status: 401 });
    for (const old of this.ctx.getWebSockets()) old.close(1000, 'replaced');
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0], headers: { 'Sec-WebSocket-Protocol': WS_PROTOCOL } });
  }

  async waiting(): Promise<boolean> {
    return this.ctx.getWebSockets().some((ws) => ws.readyState === WebSocket.OPEN);
  }

  /** Hands the room over and ends the pairing: a QR code works once. */
  async deliver(code: string, token: string): Promise<boolean> {
    const ws = this.ctx.getWebSockets().find((x) => x.readyState === WebSocket.OPEN);
    if (!ws) return false;
    ws.send(JSON.stringify({ code, token }));
    ws.close(1000, 'paired');
    await this.end();
    return true;
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code, 'closed');
    } catch {
      // already closed
    }
  }

  override async alarm(): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, 'expired');
    await this.end();
  }

  private async end(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
