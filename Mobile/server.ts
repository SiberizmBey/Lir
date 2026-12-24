import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { Request, Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import webrtcSignalHandler from './api/webrtc/signal.ts';

interface RelayClient {
  id: string;
  name: string;
  ip: string;
  connectedAt: number;
  socket: WebSocket;
}

interface PairedToken {
  token: string;
  clientName: string;
  pairedAt: number;
}

interface RelayRoom {
  roomCode: string;
  hostSecret: string;
  deviceId: string;
  deviceName: string;
  requirePin: boolean;
  pin: string;
  hostSocket: WebSocket | null;
  clients: Map<string, RelayClient>;
  tokens: Map<string, PairedToken>;
  snapshot: {
    sounds: unknown[];
    activePlaying: unknown[];
    routing: {
      masterVolume: number;
      playbackMode: 'overlap' | 'cutoff';
      primaryDeviceLabel: string;
      dualOutputEnabled: boolean;
    };
    voiceChanger: {
      enabled: boolean;
      preset: string;
      presets: unknown[];
    };
    music: Record<string, unknown>;
    updatedAt: number;
  };
  lastActiveAt: number;
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const ROOM_IDLE_TTL_MS = 15 * 60 * 1000;

const rooms = new Map<string, RelayRoom>();

function normalizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

function extractToken(req: Request): string {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  if (typeof req.query.token === 'string') {
    return req.query.token.trim();
  }
  return '';
}

function isRoomAuthorized(room: RelayRoom, token: string): boolean {
  if (!room.requirePin) return true;
  if (!token) return false;
  return room.tokens.has(token);
}

function getClientSummaryList(room: RelayRoom) {
  return Array.from(room.clients.values()).map((c) => ({
    id: c.id,
    name: c.name,
    ip: c.ip,
    connectedAt: c.connectedAt,
  }));
}

function notifyHostClients(room: RelayRoom) {
  if (!room.hostSocket || room.hostSocket.readyState !== WebSocket.OPEN) return;
  room.hostSocket.send(
    JSON.stringify({
      type: 'host:clients',
      connectedClients: getClientSummaryList(room),
    }),
  );
}

function broadcastRoomClients(room: RelayRoom, payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(serialized);
    }
  }
}

function dispatchToRoomHost(room: RelayRoom, command: Record<string, unknown>): boolean {
  if (!room.hostSocket || room.hostSocket.readyState !== WebSocket.OPEN) {
    return false;
  }
  room.hostSocket.send(
    JSON.stringify({
      type: 'remote:command',
      ...command,
      issuedAt: Date.now(),
    }),
  );
  return true;
}

const app = express();
app.use(express.json());
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.all('/api/webrtc/signal', (req: Request, res: Response) => {
  void webrtcSignalHandler(
    {
      method: req.method,
      query: req.query as Record<string, string | string[] | undefined>,
      body: req.body,
    },
    res,
  );
});

app.get('/api/relay/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    protocol: 'lir-relay-v1',
    activeRooms: rooms.size,
  });
});

app.get('/api/relay/room/:code', (req: Request, res: Response) => {
  const code = normalizeRoomCode(req.params.code);
  const room = code ? rooms.get(code) : undefined;
  if (!room) {
    return res.status(404).json({
      exists: false,
      hostConnected: false,
      error: 'Bu koda bağlı aktif Lir bilgisayarı bulunamadı.',
    });
  }
  return res.json({
    exists: true,
    roomCode: room.roomCode,
    deviceId: room.deviceId,
    deviceName: room.deviceName,
    requirePin: room.requirePin,
    hostConnected: Boolean(room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN),
    soundCount: room.snapshot.sounds.length,
    activePlayingCount: room.snapshot.activePlaying.length,
  });
});

app.post('/api/relay/pair', (req: Request, res: Response) => {
  const body = (req.body || {}) as {
    roomCode?: string;
    pin?: string;
    deviceName?: string;
  };
  const code = normalizeRoomCode(body.roomCode);
  if (!code) {
    return res.status(400).json({ error: 'Bilgisayar bağlantı kodu gerekli.' });
  }
  const room = rooms.get(code);
  if (!room) {
    return res.status(404).json({
      error: 'Bu koda sahip Lir bilgisayarı şu anda çevrimiçi değil.',
    });
  }
  if (!room.hostSocket || room.hostSocket.readyState !== WebSocket.OPEN) {
    return res.status(503).json({
      error: 'Lir masaüstü uygulaması şu anda köprüye bağlı görünmüyor.',
    });
  }

  const submittedPin = typeof body.pin === 'string' ? body.pin.trim() : '';
  if (room.requirePin && submittedPin !== room.pin) {
    return res.status(401).json({ error: 'Geçersiz eşleştirme PIN kodu.' });
  }

  const token = crypto.randomBytes(24).toString('hex');
  const clientName =
    typeof body.deviceName === 'string' && body.deviceName.trim()
      ? body.deviceName.trim().slice(0, 48)
      : 'Android Web Kumanda';

  room.tokens.set(token, {
    token,
    clientName,
    pairedAt: Date.now(),
  });
  room.lastActiveAt = Date.now();

  return res.json({
    token,
    roomCode: room.roomCode,
    deviceId: room.deviceId,
    deviceName: room.deviceName,
    wsPath: '/ws/relay',
    hostConnected: true,
  });
});

app.get('/api/relay/state', (req: Request, res: Response) => {
  const code = normalizeRoomCode(req.query.room);
  const room = code ? rooms.get(code) : undefined;
  if (!room) {
    return res.status(404).json({ error: 'Oturum bulunamadı veya süresi doldu.' });
  }
  const token = extractToken(req);
  if (!isRoomAuthorized(room, token)) {
    return res.status(401).json({ error: 'Yetkilendirme gerekli.' });
  }
  room.lastActiveAt = Date.now();
  return res.json({
    roomCode: room.roomCode,
    deviceId: room.deviceId,
    deviceName: room.deviceName,
    hostConnected: Boolean(room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN),
    ...room.snapshot,
  });
});

app.post('/api/relay/command', (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const code = normalizeRoomCode(body.roomCode ?? req.query.room);
  const room = code ? rooms.get(code) : undefined;
  if (!room) {
    return res.status(404).json({ error: 'Oturum bulunamadı.' });
  }
  const token = extractToken(req);
  if (!isRoomAuthorized(room, token)) {
    return res.status(401).json({ error: 'Yetkilendirme gerekli.' });
  }
  if (typeof body.action !== 'string') {
    return res.status(400).json({ error: 'Komut action alanı gerekli.' });
  }
  const delivered = dispatchToRoomHost(room, body);
  return res.status(delivered ? 200 : 503).json({
    ok: delivered,
    hostConnected: Boolean(room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN),
  });
});

async function startServer() {
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws/relay') {
        return;
      }

      const role = url.searchParams.get('role') || 'client';
      const roomCode = normalizeRoomCode(url.searchParams.get('room'));
      if (!roomCode) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      if (role === 'host') {
        const secret = (url.searchParams.get('secret') || '').trim();
        if (!secret || secret.length < 8) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
        const existing = rooms.get(roomCode);
        if (existing && existing.hostSecret !== secret) {
          const existingHostOpen =
            existing.hostSocket && existing.hostSocket.readyState === WebSocket.OPEN;
          if (existingHostOpen) {
            socket.write('HTTP/1.1 409 Conflict\r\n\r\n');
            socket.destroy();
            return;
          }
        }
      } else {
        const room = rooms.get(roomCode);
        if (!room) {
          socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
          socket.destroy();
          return;
        }
        const token = (url.searchParams.get('token') || '').trim();
        if (!isRoomAuthorized(room, token)) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        if (role === 'host') {
          const secret = (url.searchParams.get('secret') || '').trim();
          const existing = rooms.get(roomCode);
          let room: RelayRoom;
          if (existing && existing.hostSecret === secret) {
            room = existing;
            if (room.hostSocket && room.hostSocket !== ws) {
              try {
                room.hostSocket.close(1000, 'Superseded by newer host connection');
              } catch {
                // ignore
              }
            }
          } else {
            room = {
              roomCode,
              hostSecret: secret,
              deviceId: url.searchParams.get('deviceId') || `lir-${roomCode}`,
              deviceName: url.searchParams.get('deviceName') || 'Lir Desktop',
              requirePin: true,
              pin: '',
              hostSocket: ws,
              clients: new Map(),
              tokens: new Map(),
              snapshot: {
                sounds: [],
                activePlaying: [],
                routing: {
                  masterVolume: 0.85,
                  playbackMode: 'overlap',
                  primaryDeviceLabel: 'Varsayılan Sistem Çıkışı',
                  dualOutputEnabled: false,
                },
                voiceChanger: {
                  enabled: false,
                  preset: 'natural',
                  presets: [],
                },
                music: {
                  requestId: '',
                  provider: 'spotify',
                  query: '',
                  status: 'idle',
                  error: '',
                  results: [],
                  addedTitle: '',
                  updatedAt: 0,
                },
                updatedAt: Date.now(),
              },
              lastActiveAt: Date.now(),
            };
            rooms.set(roomCode, room);
          }

          room.hostSocket = ws;
          room.lastActiveAt = Date.now();
          notifyHostClients(room);
          broadcastRoomClients(room, {
            type: 'state:update',
            roomCode: room.roomCode,
            deviceId: room.deviceId,
            deviceName: room.deviceName,
            hostConnected: true,
            ...room.snapshot,
          });

          ws.on('message', (raw) => {
            room.lastActiveAt = Date.now();
            try {
              const msg = JSON.parse(raw.toString()) as {
                type?: string;
                deviceId?: string;
                deviceName?: string;
                requirePin?: boolean;
                pin?: string;
                rotateTokens?: boolean;
                snapshot?: Partial<RelayRoom['snapshot']>;
              };
              if (msg.type === 'ping') {
                ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
                return;
              }
              if (msg.type === 'host:config') {
                if (typeof msg.deviceId === 'string' && msg.deviceId.trim()) {
                  room.deviceId = msg.deviceId.trim().slice(0, 48);
                }
                if (typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
                  room.deviceName = msg.deviceName.trim().slice(0, 48);
                }
                if (typeof msg.requirePin === 'boolean') {
                  room.requirePin = msg.requirePin;
                }
                if (typeof msg.pin === 'string') {
                  const pinChanged = room.pin && room.pin !== msg.pin.trim();
                  room.pin = msg.pin.trim();
                  if (pinChanged || msg.rotateTokens) {
                    room.tokens.clear();
                    for (const client of room.clients.values()) {
                      try {
                        client.socket.close(4001, 'PIN changed by host');
                      } catch {
                        // ignore
                      }
                    }
                    room.clients.clear();
                    notifyHostClients(room);
                  }
                }
                return;
              }
              if (msg.type === 'host:sync' && msg.snapshot) {
                room.snapshot = {
                  sounds: Array.isArray(msg.snapshot.sounds)
                    ? msg.snapshot.sounds
                    : room.snapshot.sounds,
                  activePlaying: Array.isArray(msg.snapshot.activePlaying)
                    ? msg.snapshot.activePlaying
                    : room.snapshot.activePlaying,
                  routing: msg.snapshot.routing || room.snapshot.routing,
                  voiceChanger: msg.snapshot.voiceChanger || room.snapshot.voiceChanger,
                  music:
                    msg.snapshot.music && typeof msg.snapshot.music === 'object'
                      ? msg.snapshot.music
                      : room.snapshot.music,
                  updatedAt: Date.now(),
                };
                broadcastRoomClients(room, {
                  type: 'state:update',
                  roomCode: room.roomCode,
                  deviceId: room.deviceId,
                  deviceName: room.deviceName,
                  hostConnected: true,
                  ...room.snapshot,
                });
              }
            } catch {
              // ignore malformed messages
            }
          });

          ws.on('close', () => {
            if (room.hostSocket === ws) {
              room.hostSocket = null;
              room.lastActiveAt = Date.now();
              broadcastRoomClients(room, {
                type: 'state:update',
                roomCode: room.roomCode,
                deviceId: room.deviceId,
                deviceName: room.deviceName,
                hostConnected: false,
                ...room.snapshot,
              });
            }
          });
          return;
        }

        // Client connection
        const room = rooms.get(roomCode);
        if (!room) {
          ws.close(4004, 'Room not found');
          return;
        }

        const token = (url.searchParams.get('token') || '').trim();
        const pairedMeta = room.tokens.get(token);
        const clientName =
          url.searchParams.get('name')?.trim().slice(0, 48) ||
          pairedMeta?.clientName ||
          'Android Web Kumanda';
        const clientId = crypto.randomUUID();
        const remoteIp =
          (request.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
          request.socket.remoteAddress ||
          'Web';

        room.clients.set(clientId, {
          id: clientId,
          name: clientName,
          ip: remoteIp.replace(/^::ffff:/, ''),
          connectedAt: Date.now(),
          socket: ws,
        });
        room.lastActiveAt = Date.now();
        notifyHostClients(room);

        ws.send(
          JSON.stringify({
            type: 'state:init',
            roomCode: room.roomCode,
            deviceId: room.deviceId,
            deviceName: room.deviceName,
            hostConnected: Boolean(room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN),
            ...room.snapshot,
          }),
        );

        ws.on('message', (raw) => {
          room.lastActiveAt = Date.now();
          try {
            const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
            const msgType = typeof msg.type === 'string' ? msg.type : '';
            if (msgType === 'ping') {
              ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
              return;
            }
            if (msgType === 'pong') return;
            if (msgType === 'state:request') {
              ws.send(
                JSON.stringify({
                  type: 'state:init',
                  roomCode: room.roomCode,
                  deviceId: room.deviceId,
                  deviceName: room.deviceName,
                  hostConnected: Boolean(
                    room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN,
                  ),
                  ...room.snapshot,
                }),
              );
              return;
            }
            const action = typeof msg.action === 'string' ? msg.action : msgType;
            if (action) {
              const delivered = dispatchToRoomHost(room, { ...msg, action });
              ws.send(JSON.stringify({ type: 'command:ack', action, ok: delivered }));
            }
          } catch {
            // ignore invalid payloads
          }
        });

        ws.on('close', () => {
          room.clients.delete(clientId);
          notifyHostClients(room);
        });
      });
    } catch {
      socket.destroy();
    }
  });

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    const pingMsg = JSON.stringify({ type: 'ping', ts: now });
    for (const [code, room] of rooms.entries()) {
      const hostOpen = Boolean(room.hostSocket && room.hostSocket.readyState === WebSocket.OPEN);
      if (hostOpen) {
        room.hostSocket!.send(pingMsg);
      }
      for (const client of room.clients.values()) {
        if (client.socket.readyState === WebSocket.OPEN) {
          client.socket.send(pingMsg);
        }
      }
      if (!hostOpen && room.clients.size === 0 && now - room.lastActiveAt > ROOM_IDLE_TTL_MS) {
        rooms.delete(code);
      }
    }
  }, 25000);
  heartbeatTimer.unref();

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(503).send('Build bulunamadı. Lütfen önce "npm run build" çalıştırın.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Lir Android Remote + Relay server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lir Android Remote server:', err);
  process.exit(1);
});
