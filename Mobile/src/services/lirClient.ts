import {
  BridgeCapabilities,
  ConnectionMode,
  DiscoveredHost,
  PairResponse,
  RelayRoomInfo,
  RemoteDiscoveryInfo,
  RemoteStateSnapshot,
  RemoteTransport,
} from '../types';

interface NativeBridgeWindow {
  Capacitor?: { isNativePlatform?: () => boolean };
  LirNative?: { getWifiIp?: () => string };
}

// APK içinde mi çalışıyoruz? (Capacitor Android WebView)
// LirNative köprüsü yalnızca APK'da bulunur; en güvenilir işaret bu.
export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as NativeBridgeWindow;
  if (w.LirNative) return true;
  try {
    return Boolean(w.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

function getNativeWifiIp(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window as unknown as NativeBridgeWindow).LirNative?.getWifiIp?.()?.trim() || '';
  } catch {
    return '';
  }
}

export function getDefaultRelayUrl(): string {
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    return window.location.origin;
  }
  return 'https://lirandroid.anticvalley.com.tr';
}

export function normalizeBaseUrl(rawInput: string): string {
  let value = rawInput.trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) {
    const isLocalIp =
      /^(localhost|127\.0\.0\.1|\d{1,3}(\.\d{1,3}){3})(:\d+)?$/i.test(value);
    value = isLocalIp ? `http://${value}` : `https://${value}`;
  }
  try {
    const parsed = new URL(value);
    if (!parsed.port && parsed.hostname !== 'localhost') {
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname)) {
        parsed.port = '3000';
      }
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function isMixedContentBlocked(targetUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  // APK'da karışık içerik serbest (Capacitor allowMixedContent).
  if (isNativeApp()) return false;
  if (window.location.protocol !== 'https:') return false;
  try {
    const target = new URL(targetUrl);
    if (target.protocol !== 'http:') return false;
    return target.hostname !== 'localhost' && target.hostname !== '127.0.0.1';
  } catch {
    return false;
  }
}

export async function checkBridgeCapabilities(
  relayBaseUrl: string,
): Promise<BridgeCapabilities> {
  const baseUrl = normalizeBaseUrl(relayBaseUrl);
  if (!baseUrl) {
    return { webrtcAvailable: false, webrtcStorage: null, wsRelayAvailable: false };
  }

  const checkRtc = async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`${baseUrl}/api/webrtc/signal?action=status`, {
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false, storage: null as 'redis' | 'memory' | null };
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        protocol?: string;
        storage?: 'redis' | 'memory';
      } | null;
      if (data?.ok && data.protocol === 'lir-webrtc-signal-v1') {
        return { ok: true, storage: data.storage ?? 'memory' };
      }
      return { ok: false, storage: null };
    } catch {
      return { ok: false, storage: null };
    } finally {
      window.clearTimeout(timer);
    }
  };

  const checkWs = async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`${baseUrl}/api/relay/health`, {
        signal: controller.signal,
      });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        protocol?: string;
      } | null;
      return Boolean(data?.ok && data?.protocol === 'lir-relay-v1');
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  };

  const [rtc, wsOk] = await Promise.all([checkRtc(), checkWs()]);
  return {
    webrtcAvailable: rtc.ok,
    webrtcStorage: rtc.storage,
    wsRelayAvailable: wsOk,
  };
}

export async function probeAnyRoom(
  relayBaseUrl: string,
  roomCode: string,
): Promise<RelayRoomInfo | null> {
  const baseUrl = normalizeBaseUrl(relayBaseUrl);
  const cleanCode = normalizeRoomCode(roomCode);
  if (!baseUrl || !cleanCode) return null;

  const tryRtc = async (): Promise<RelayRoomInfo | null> => {
    try {
      const res = await fetch(
        `${baseUrl}/api/webrtc/signal?action=room&roomCode=${encodeURIComponent(cleanCode)}`,
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        exists?: boolean;
        roomCode?: string;
        deviceId?: string;
        deviceName?: string;
        requirePin?: boolean;
        soundCount?: number;
      };
      if (!data.exists) return null;
      return {
        exists: true,
        transport: 'webrtc',
        roomCode: data.roomCode || cleanCode,
        deviceId: data.deviceId || `lir-${cleanCode}`,
        deviceName: data.deviceName || 'Lir Masaüstü',
        requirePin: Boolean(data.requirePin),
        hostConnected: true,
        soundCount: data.soundCount ?? 0,
        activePlayingCount: 0,
      };
    } catch {
      return null;
    }
  };

  const tryWs = async (): Promise<RelayRoomInfo | null> => {
    try {
      const res = await fetch(`${baseUrl}/api/relay/room/${encodeURIComponent(cleanCode)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as Omit<RelayRoomInfo, 'transport'>;
      if (!data.exists) return null;
      return { ...data, transport: 'ws' };
    } catch {
      return null;
    }
  };

  const [rtcInfo, wsInfo] = await Promise.all([tryRtc(), tryWs()]);
  return rtcInfo || wsInfo;
}

export async function pairWithRelayHost(
  relayBaseUrl: string,
  roomCode: string,
  pin: string,
  deviceName: string,
): Promise<PairResponse> {
  const baseUrl = normalizeBaseUrl(relayBaseUrl);
  const cleanCode = normalizeRoomCode(roomCode);
  const res = await fetch(`${baseUrl}/api/relay/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomCode: cleanCode,
      pin: pin.trim(),
      deviceName: deviceName.trim() || 'Android Web Kumanda',
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<PairResponse> & {
    error?: string;
  };
  if (!res.ok || !payload.token) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }
  return payload as PairResponse;
}

export async function probeLirHost(
  candidateUrl: string,
  timeoutMs = 1400,
): Promise<DiscoveredHost | null> {
  const baseUrl = normalizeBaseUrl(candidateUrl);
  if (!baseUrl || isMixedContentBlocked(baseUrl)) return null;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = performance.now();

  try {
    const res = await fetch(`${baseUrl}/api/remote/info`, {
      method: 'GET',
      signal: controller.signal,
      mode: 'cors',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RemoteDiscoveryInfo;
    if (!data || data.protocol !== 'lir-remote-v1') return null;
    return {
      ...data,
      baseUrl,
      latencyMs: Math.max(1, Math.round(performance.now() - startedAt)),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function detectDefaultSubnetPrefix(): string {
  if (typeof window === 'undefined') return '192.168.1';
  const nativeIp = getNativeWifiIp();
  const nativeMatch = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(nativeIp);
  if (nativeMatch) return nativeMatch[1];
  const host = window.location.hostname;
  const match = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(host);
  if (match) return match[1];
  return '192.168.1';
}

export async function scanLanForLirHosts(
  subnetPrefix: string,
  port = 3000,
  onProgress?: (scanned: number, total: number) => void,
  onFound?: (host: DiscoveredHost) => void,
  signal?: AbortSignal,
): Promise<DiscoveredHost[]> {
    if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    !isNativeApp()
  ) {
    return [];
  }
  const foundMap = new Map<string, DiscoveredHost>();
  const cleanPrefix = subnetPrefix.trim().replace(/\.$/, '');
  const candidates: string[] = [];

  if (typeof window !== 'undefined') {
    const originHost = `${window.location.protocol}//${window.location.hostname}:${port}`;
    candidates.push(originHost);
    if (window.location.port && window.location.port !== String(port)) {
      candidates.push(window.location.origin);
    }
  }
  candidates.push(`http://127.0.0.1:${port}`);

  if (/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(cleanPrefix)) {
    for (let i = 1; i <= 254; i++) {
      candidates.push(`http://${cleanPrefix}.${i}:${port}`);
    }
  }

  const uniqueCandidates = Array.from(new Set(candidates));
  const total = uniqueCandidates.length;
  let completed = 0;
  const BATCH_SIZE = 28;

  for (let start = 0; start < uniqueCandidates.length; start += BATCH_SIZE) {
    if (signal?.aborted) break;
    const batch = uniqueCandidates.slice(start, start + BATCH_SIZE);
    await Promise.all(
      batch.map(async (url) => {
        if (signal?.aborted) return;
        const host = await probeLirHost(url, 850);
        if (host && !foundMap.has(host.deviceId)) {
          foundMap.set(host.deviceId, host);
          onFound?.(host);
        }
        completed += 1;
        onProgress?.(completed, total);
      }),
    );
  }

  return Array.from(foundMap.values());
}

export async function pairWithLirHost(
  baseUrl: string,
  pin: string,
  deviceName: string,
): Promise<PairResponse> {
  let res: Response;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    res = await fetch(`${normalizeBaseUrl(baseUrl)}/api/remote/pair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pin: pin.trim(),
        deviceName: deviceName.trim() || 'Android Web Kumanda',
      }),
      signal: controller.signal,
    });
  } catch {
    throw new Error(
      'Bilgisayara ulaşılamadı. Aynı Wi-Fi ağında olduğunuzdan, Lir masaüstü uygulamasının açık olduğundan ve güvenlik duvarının izin verdiğinden emin olun.',
    );
  } finally {
    window.clearTimeout(timer);
  }

  const payload = (await res.json().catch(() => ({}))) as Partial<PairResponse> & {
    error?: string;
  };
  if (!res.ok || !payload.token) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }
  return payload as PairResponse;
}

export async function fetchRemoteState(
  mode: ConnectionMode,
  baseUrl: string,
  token: string,
  roomCode?: string,
): Promise<RemoteStateSnapshot> {
  const cleanBase = normalizeBaseUrl(baseUrl);
  const endpoint =
    mode === 'relay'
      ? `${cleanBase}/api/relay/state?room=${encodeURIComponent(normalizeRoomCode(roomCode || ''))}`
      : `${cleanBase}/api/remote/state`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new Error(
      'Bilgisayara ulaşılamadı. Aynı Wi-Fi ağında olduğunuzdan ve Lir masaüstü uygulamasının açık olduğundan emin olun.',
    );
  } finally {
    window.clearTimeout(timer);
  }
  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
    const err = new Error(errPayload.error || `HTTP ${res.status}`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as RemoteStateSnapshot;
}

export async function sendRestCommand(
  mode: ConnectionMode,
  baseUrl: string,
  token: string,
  command: Record<string, unknown>,
  roomCode?: string,
): Promise<boolean> {
  try {
    const cleanBase = normalizeBaseUrl(baseUrl);
    const endpoint =
      mode === 'relay' ? `${cleanBase}/api/relay/command` : `${cleanBase}/api/remote/command`;
    const body =
      mode === 'relay'
        ? { ...command, roomCode: normalizeRoomCode(roomCode || '') }
        : command;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function buildWsUrl(
  mode: ConnectionMode,
  baseUrl: string,
  token: string,
  clientName: string,
  roomCode?: string,
): string {
  const parsed = new URL(baseUrl);
  const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({
    role: 'client',
    token,
    name: clientName || 'Android Web Kumanda',
  });
  if (mode === 'relay') {
    params.set('room', normalizeRoomCode(roomCode || ''));
    return `${wsProto}//${parsed.host}/ws/relay?${params.toString()}`;
  }
  return `${wsProto}//${parsed.host}/ws/remote?${params.toString()}`;
}

export type SocketStatus = 'disconnected' | 'connecting' | 'connected' | 'unauthorized';

export interface RemoteClientCallbacks {
  onStatus: (status: SocketStatus) => void;
  onState: (state: RemoteStateSnapshot) => void;
  onPairToken?: (pairToken: string) => void;
}

export interface RemoteConnectionHandle {
  connect: () => void;
  sendCommand: (action: string, payload?: Record<string, unknown>) => void;
  requestState: () => void;
  dispose: () => void;
}

export class LirRemoteSocket implements RemoteConnectionHandle {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private disposed = false;

  constructor(
    private readonly mode: ConnectionMode,
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly clientName: string,
    private readonly callbacks: RemoteClientCallbacks,
    private readonly roomCode?: string,
  ) {}

  public connect() {
    this.disposed = false;
    this.openSocket();
  }

  private openSocket() {
    if (this.disposed) return;
    this.callbacks.onStatus('connecting');

    try {
      const wsUrl = buildWsUrl(
        this.mode,
        this.baseUrl,
        this.token,
        this.clientName,
        this.roomCode,
      );
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.disposed) {
          ws.close();
          return;
        }
        this.callbacks.onStatus('connected');
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as RemoteStateSnapshot & {
            type?: string;
          };
          if (msg.type === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
            }
            return;
          }
          if (msg.type === 'state:init' || msg.type === 'state:update') {
            this.callbacks.onState(msg);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = (event) => {
        if (this.ws === ws) this.ws = null;
        if (this.disposed) {
          this.callbacks.onStatus('disconnected');
          return;
        }
        if (event.code === 4001 || event.code === 4003 || event.code === 4004) {
          this.callbacks.onStatus('unauthorized');
          return;
        }
        this.callbacks.onStatus('disconnected');
        this.reconnectTimer = window.setTimeout(() => {
          this.openSocket();
        }, 2500);
      };

      ws.onerror = () => {
        // handled via onclose
      };
    } catch {
      this.callbacks.onStatus('disconnected');
      if (!this.disposed) {
        this.reconnectTimer = window.setTimeout(() => {
          this.openSocket();
        }, 3500);
      }
    }
  }

  public sendCommand(action: string, payload: Record<string, unknown> = {}) {
    const command = { action, ...payload };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(command));
      return;
    }
    void sendRestCommand(this.mode, this.baseUrl, this.token, command, this.roomCode);
  }

  public requestState() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'state:request' }));
      return;
    }
    void fetchRemoteState(this.mode, this.baseUrl, this.token, this.roomCode)
      .then((snapshot) => this.callbacks.onState(snapshot))
      .catch(() => {
        // ignore transient errors
      });
  }

  public dispose() {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
  }
}

export async function establishWebRtcSession(params: {
  baseUrl: string;
  roomCode: string;
  clientName: string;
  pin?: string;
  pairToken?: string;
  signal?: AbortSignal;
}): Promise<{
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  deviceId: string;
  deviceName: string;
  pairToken: string;
  initialState: RemoteStateSnapshot | null;
}> {
  const signalEndpoint = `${normalizeBaseUrl(params.baseUrl)}/api/webrtc/signal`;
  const cleanCode = normalizeRoomCode(params.roomCode);
  const sessionId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ],
  });

  const dc = pc.createDataChannel('lir-control', { ordered: true });
  let initialState: RemoteStateSnapshot | null = null;
  let capturedToken = params.pairToken || '';

  const channelOpenPromise = new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error('WebRTC bağlantısı zaman aşımına uğradı. Aynı ağda olduğunuzdan veya güvenlik duvarının izin verdiğinden emin olun.'));
    }, 22000);

    dc.onopen = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    dc.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error('WebRTC veri kanalı açılamadı.'));
    };
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as RemoteStateSnapshot & {
          type?: string;
          pairToken?: string;
        };
        if (msg.type === 'auth:paired' && msg.pairToken) {
          capturedToken = msg.pairToken;
        } else if (msg.type === 'state:init' || msg.type === 'state:update') {
          initialState = msg;
        }
      } catch {
        // ignore
      }
    };
  });

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await new Promise<void>((resolve) => {
      if (pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      const timeout = window.setTimeout(resolve, 1500);
      const onState = () => {
        if (pc.iceGatheringState === 'complete') {
          window.clearTimeout(timeout);
          pc.removeEventListener('icegatheringstatechange', onState);
          resolve();
        }
      };
      pc.addEventListener('icegatheringstatechange', onState);
    });

    const offerRes = await fetch(signalEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: params.signal,
      body: JSON.stringify({
        action: 'client-offer',
        roomCode: cleanCode,
        sessionId,
        deviceName: params.clientName || 'Android Web Kumanda',
        pin: params.pin?.trim(),
        pairToken: params.pairToken?.trim(),
        sdp: pc.localDescription,
      }),
    });

    const offerPayload = (await offerRes.json().catch(() => ({}))) as {
      error?: string;
      deviceId?: string;
      deviceName?: string;
    };
    if (!offerRes.ok) {
      throw new Error(offerPayload.error || `HTTP ${offerRes.status}`);
    }

    const startedAt = Date.now();
    let answered = false;

    // Masaüstü boştayken 12 sn'de bir yoklar; yanıtı kaçırmamak için 20 sn bekle.
    while (!answered && Date.now() - startedAt < 20000) {
      if (params.signal?.aborted) {
        throw new Error('Bağlantı iptal edildi.');
      }
      const pollRes = await fetch(
        `${signalEndpoint}?action=client-poll&roomCode=${encodeURIComponent(
          cleanCode,
        )}&sessionId=${encodeURIComponent(sessionId)}`,
        { signal: params.signal },
      );

      if (pollRes.ok) {
        const pollData = (await pollRes.json()) as {
          ready?: boolean;
          status?: 'ok' | 'rejected';
          reason?: string;
          sdp?: RTCSessionDescriptionInit;
          deviceId?: string;
          deviceName?: string;
        };

        if (pollData.ready) {
          if (pollData.status === 'rejected') {
            throw new Error(pollData.reason || 'Geçersiz eşleştirme PIN kodu.');
          }
          if (pollData.sdp) {
            await pc.setRemoteDescription(pollData.sdp);
            answered = true;
            break;
          }
        }
      }

      await new Promise((r) => window.setTimeout(r, 1000));
    }

    if (!answered) {
      throw new Error('Masaüstü Lir uygulamasından yanıt alınamadı.');
    }

    await channelOpenPromise;

    // Wait briefly for initial state:init / auth:paired frames that arrive right on open
    await new Promise((r) => window.setTimeout(r, 120));

    return {
      pc,
      dc,
      deviceId: offerPayload.deviceId || `lir-${cleanCode}`,
      deviceName: offerPayload.deviceName || 'Lir Masaüstü',
      pairToken: capturedToken,
      initialState,
    };
  } catch (err) {
    try {
      dc.close();
      pc.close();
    } catch {
      // ignore
    }
    throw err;
  }
}

export class LirWebRtcSocket implements RemoteConnectionHandle {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private reconnectTimer: number | null = null;
  private visibilityHandler: (() => void) | null = null;
  private retryAttempt = 0;
  private disposed = false;

  constructor(
    private readonly baseUrl: string,
    private readonly roomCode: string,
    private readonly clientName: string,
    private pairToken: string,
    private readonly callbacks: RemoteClientCallbacks,
    initialSession?: { pc: RTCPeerConnection; dc: RTCDataChannel },
  ) {
    if (initialSession) {
      this.pc = initialSession.pc;
      this.dc = initialSession.dc;
    }
  }

  public connect() {
    this.disposed = false;
    if (this.dc && this.dc.readyState === 'open' && this.pc) {
      this.attachChannel(this.pc, this.dc);
      this.callbacks.onStatus('connected');
      try {
        this.dc.send(JSON.stringify({ type: 'state:request' }));
      } catch {
        // ignore
      }
      return;
    }
    void this.openPeer();
  }

  private attachChannel(pc: RTCPeerConnection, dc: RTCDataChannel) {
    this.pc = pc;
    this.dc = dc;

    dc.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as RemoteStateSnapshot & {
          type?: string;
          pairToken?: string;
        };
        if (msg.type === 'ping') {
          if (dc.readyState === 'open') {
            dc.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
          }
          return;
        }
        if (msg.type === 'auth:paired' && msg.pairToken) {
          this.pairToken = msg.pairToken;
          this.callbacks.onPairToken?.(msg.pairToken);
          return;
        }
        if (msg.type === 'state:init' || msg.type === 'state:update') {
          this.callbacks.onState(msg);
        }
      } catch {
        // ignore
      }
    };

    const scheduleReconnect = () => {
      if (this.pc === pc) {
        this.pc = null;
        this.dc = null;
      }
      try {
        pc.close();
      } catch {
        // ignore
      }
      if (this.disposed) {
        this.callbacks.onStatus('disconnected');
        return;
      }
      this.callbacks.onStatus('disconnected');
      this.scheduleRetry();
    };

    dc.onclose = scheduleReconnect;
    pc.onconnectionstatechange = () => {
      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'closed' ||
        pc.connectionState === 'disconnected'
      ) {
        scheduleReconnect();
      }
    };
  }

  private async openPeer() {
    if (this.disposed) return;
    this.callbacks.onStatus('connecting');

    try {
      const session = await establishWebRtcSession({
        baseUrl: this.baseUrl,
        roomCode: this.roomCode,
        clientName: this.clientName,
        pairToken: this.pairToken,
      });

      if (this.disposed) {
        session.dc.close();
        session.pc.close();
        return;
      }

      if (session.pairToken) {
        this.pairToken = session.pairToken;
        this.callbacks.onPairToken?.(session.pairToken);
      }
      if (session.initialState) {
        this.callbacks.onState(session.initialState);
      }

      this.retryAttempt = 0;
      this.attachChannel(session.pc, session.dc);
      this.callbacks.onStatus('connected');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('PIN') || msg.includes('yetki')) {
        this.callbacks.onStatus('unauthorized');
        return;
      }
      this.callbacks.onStatus('disconnected');
      this.scheduleRetry();
    }
  }

  private scheduleRetry() {
    if (this.disposed || this.reconnectTimer !== null) return;
    // Artan bekleme: 2, 4, 8, 16, 30, 30... saniye. Kopuk sayfa sinyal
    // sunucusunu sürekli yoklamaz.
    const attempt = Math.min(this.retryAttempt, 5);
    this.retryAttempt += 1;
    const delay = Math.min(30000, 2000 * Math.pow(2, attempt));
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        this.waitForVisible();
        return;
      }
      void this.openPeer();
    }, delay);
  }

  // Sayfa arka plandayken (telefon ekranı kapalı vb.) sinyal isteği gönderme.
  private waitForVisible() {
    if (typeof document === 'undefined' || this.visibilityHandler) return;
    this.visibilityHandler = () => {
      if (document.visibilityState === 'hidden') return;
      this.removeVisibilityHandler();
      if (this.disposed) return;
      this.retryAttempt = 0;
      void this.openPeer();
    };
    document.addEventListener('visibilitychange', this.visibilityHandler);
  }

  private removeVisibilityHandler() {
    if (typeof document !== 'undefined' && this.visibilityHandler) {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.visibilityHandler = null;
  }

  public sendCommand(action: string, payload: Record<string, unknown> = {}) {
    if (this.dc && this.dc.readyState === 'open') {
      this.dc.send(JSON.stringify({ action, ...payload }));
    }
  }

  public requestState() {
    if (this.dc && this.dc.readyState === 'open') {
      try {
        this.dc.send(JSON.stringify({ type: 'state:request' }));
      } catch {
        // ignore
      }
    }
  }

  public dispose() {
    this.disposed = true;
    this.removeVisibilityHandler();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    try {
      this.dc?.close();
      this.pc?.close();
    } catch {
      // ignore
    }
    this.dc = null;
    this.pc = null;
  }
}

export function createRemoteSocket(params: {
  mode: ConnectionMode;
  transport?: RemoteTransport;
  baseUrl: string;
  token: string;
  clientName: string;
  callbacks: RemoteClientCallbacks;
  roomCode?: string;
  initialRtcSession?: { pc: RTCPeerConnection; dc: RTCDataChannel };
}): RemoteConnectionHandle {
  if (params.mode === 'relay' && params.transport === 'webrtc') {
    return new LirWebRtcSocket(
      params.baseUrl,
      params.roomCode || '',
      params.clientName,
      params.token,
      params.callbacks,
      params.initialRtcSession,
    );
  }
  return new LirRemoteSocket(
    params.mode,
    params.baseUrl,
    params.token,
    params.clientName,
    params.callbacks,
    params.roomCode,
  );
}
