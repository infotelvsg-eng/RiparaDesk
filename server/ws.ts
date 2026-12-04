import crypto from 'node:crypto';
import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { ConnectedStation, WSServerEvent } from '../shared/types';
import { verifySessionToken } from './auth';
import { db } from './db';

interface TrackedClient {
  ws: WebSocket;
  station: ConnectedStation;
}

class RealtimeSyncHub {
  private wss: WebSocketServer | null = null;
  private clients = new Map<string, TrackedClient>();

  public attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url || '/', 'http://localhost');
      const token = url.searchParams.get('token') || '';
      const session = verifySessionToken(token);
      if (
        !session ||
        (session.operatorId !== 'op_env_admin' && !db.findOperatorById(session.operatorId))
      ) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const clientId = url.searchParams.get('clientId') || crypto.randomUUID();
      const station: ConnectedStation = {
        clientId,
        operatorName: session.displayName,
        role: session.role,
        connectedAt: new Date().toISOString(),
      };

      const previous = this.clients.get(clientId);
      if (previous && previous.ws !== ws && previous.ws.readyState === WebSocket.OPEN) {
        previous.ws.close(4000, 'Replaced by new connection');
      }

      this.clients.set(clientId, { ws, station });
      this.broadcastPresence();

      ws.on('close', () => {
        if (this.clients.get(clientId)?.ws === ws) {
          this.clients.delete(clientId);
          this.broadcastPresence();
        }
      });

      ws.on('error', () => {
        if (this.clients.get(clientId)?.ws === ws) {
          this.clients.delete(clientId);
          this.broadcastPresence();
        }
      });
    });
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
    for (const { ws } of this.clients.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  }
}

export const realtimeHub = new RealtimeSyncHub();
