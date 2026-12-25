import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { ConnectedStation, WSServerEvent } from '../shared/types';
import { verifySessionToken } from './auth';
import { db } from './db';
import { getLocalLicenseGateStatus } from './licenseService';

interface TrackedClient {
  ws: WebSocket;
  operatorId: string;
  station: ConnectedStation;
}

const SAFE_CLIENT_ID_REGEX = /^[A-Za-z0-9._:-]{1,64}$/;

export function sanitizeWsClientId(rawClientId: string | null | undefined): string {
  const trimmed = typeof rawClientId === 'string' ? rawClientId.trim() : '';
  if (trimmed && SAFE_CLIENT_ID_REGEX.test(trimmed)) {
    return trimmed;
  }
  return crypto.randomUUID();
}

export function buildWsClientKey(operatorId: string, clientId: string): string {
  return `${operatorId}:${clientId}`;
}

class RealtimeSyncHub {
  private wss: WebSocketServer | null = null;
  private clients = new Map<string, TrackedClient>();

  public attach(server: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req, socket, head) => {
      let pathname = '';
      try {
        pathname = new URL(req.url || '/', 'http://localhost').pathname;
      } catch {
        socket.destroy();
        return;
      }
      if (pathname !== '/ws') {
        return;
      }
      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.wss?.emit('connection', ws, req);
      });
    });

    this.wss.on('connection', async (ws, req) => {
      let url: URL;
      try {
        url = new URL(req.url || '/', 'http://localhost');
      } catch {
        ws.close(4002, 'Invalid URL');
        return;
      }
      const token = url.searchParams.get('token') || '';
      const session = verifySessionToken(token);
      if (!session) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const licenseStatus = await getLocalLicenseGateStatus();
      if (!licenseStatus.valid) {
        ws.close(4003, 'License required');
        return;
      }

      let liveDisplayName = session.displayName;
      let liveRole = session.role;
      if (session.operatorId !== 'op_env_admin') {
        const liveOp = db.findOperatorById(session.operatorId);
        if (!liveOp || !liveOp.active) {
          ws.close(4001, 'Unauthorized');
          return;
        }
        liveDisplayName = liveOp.displayName;
        liveRole = liveOp.role;
      }

      const clientId = sanitizeWsClientId(url.searchParams.get('clientId'));
      const clientKey = buildWsClientKey(session.operatorId, clientId);
      const station: ConnectedStation = {
        clientId,
        operatorName: liveDisplayName,
        role: liveRole,
        connectedAt: new Date().toISOString(),
      };

      const previous = this.clients.get(clientKey);
      if (previous && previous.ws !== ws && previous.ws.readyState === WebSocket.OPEN) {
        previous.ws.close(4000, 'Replaced by new connection');
      }

      this.clients.set(clientKey, { ws, operatorId: session.operatorId, station });
      this.broadcastPresence();

      ws.on('close', () => {
        if (this.clients.get(clientKey)?.ws === ws) {
          this.clients.delete(clientKey);
          this.broadcastPresence();
        }
      });

      ws.on('error', () => {
        if (this.clients.get(clientKey)?.ws === ws) {
          this.clients.delete(clientKey);
          this.broadcastPresence();
        }
      });
    });
  }

  public disconnectOperator(operatorId: string) {
    let removed = false;
    for (const [key, tracked] of this.clients.entries()) {
      if (tracked.operatorId === operatorId) {
        this.clients.delete(key);
        removed = true;
        if (tracked.ws.readyState === WebSocket.OPEN) {
          try {
            tracked.ws.close(4001, 'Account deactivated');
          } catch {
            // ignore close error
          }
        }
      }
    }
    if (removed) {
      this.broadcastPresence();
    }
  }

  public getConnectedStations(): ConnectedStation[] {
    return Array.from(this.clients.values()).map((c) => c.station);
  }

  public broadcastPresence() {
    this.broadcast({
      type: 'presence:update',
      stations: this.getConnectedStations(),
    });
  }

  public broadcast(event: WSServerEvent) {
    const payload = JSON.stringify(event);
    for (const [clientKey, { ws }] of this.clients.entries()) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(payload);
        } catch {
          this.clients.delete(clientKey);
        }
      }
    }
  }
}

export const realtimeHub = new RealtimeSyncHub();
