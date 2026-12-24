import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Square,
  AlertTriangle,
  Volume2,
  SlidersHorizontal,
  Settings,
  Search,
  Music2,
  Maximize2,
  Minimize2,
  Moon,
  Wifi,
  X,
} from 'lucide-react';
import {
  ActiveTab,
  ConnectionMode,
  RemoteLanguage,
  RemoteMusicProvider,
  RemoteStateSnapshot,
  SavedHostConnection,
  ThemePreference,
} from './types';
import {
  RemoteConnectionHandle,
  SocketStatus,
  checkBridgeCapabilities,
  createRemoteSocket,
  establishWebRtcSession,
  fetchRemoteState,
  getDefaultRelayUrl,
  isNativeApp,
  normalizeBaseUrl,
  normalizeRoomCode,
  pairWithLirHost,
  pairWithRelayHost,
  probeAnyRoom,
} from './services/lirClient';
import { createTranslator } from './i18n';
import { ConnectScreen } from './components/ConnectScreen';
import { SoundPadGrid } from './components/SoundPadGrid';
import { VoicePanel } from './components/VoicePanel';
import { RoutingPanel } from './components/RoutingPanel';
import { ConnectionTab } from './components/ConnectionTab';
import { StandbyMode, THEMES } from './components/StandbyMode';
import { MusicPanel } from './components/MusicPanel';
import { LirLogo } from './components/LirLogo';
import { isMobileTouchDevice, useLandscapeFullscreen } from './utils/screenOrientation';
import { useWakeLock } from './utils/useWakeLock';

const STORAGE_THEME = 'lir_remote_theme_v1';
const STORAGE_STANDBY_THEME = 'lir_standby_theme_v1';
const STORAGE_STANDBY_AMOLED_PROTECTION = 'lir_standby_amoled_protection_v1';
const STORAGE_LANG = 'lir_remote_lang_v1';
const STORAGE_DEVICE_NAME = 'lir_remote_device_name_v1';
const STORAGE_SAVED_HOSTS = 'lir_remote_hosts_v1';
const STORAGE_ACTIVE_ID = 'lir_remote_active_host_v1';
const STANDBY_IDLE_MS = 5 * 60 * 1000;

function readSavedHosts(): SavedHostConnection[] {
  try {
    const raw = localStorage.getItem(STORAGE_SAVED_HOSTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      mode: item?.mode === 'direct' ? 'direct' : 'relay',
    }));
  } catch {
    return [];
  }
}

export default function App() {
  const queryParams = useMemo(() => {
    if (typeof window === 'undefined') {
      return {
        mode: 'relay' as ConnectionMode,
        relay: getDefaultRelayUrl(),
        room: '',
        host: '',
        pin: '',
      };
    }
    const params = new URLSearchParams(window.location.search);
    const room = normalizeRoomCode(params.get('room') || params.get('code') || '');
    const host = params.get('host') || '';
    const relay = params.get('relay') || getDefaultRelayUrl();
    const pin = params.get('pin') || '';
    // APK'da varsayılan olarak yerel ağ (sunucusuz) bağlantısı açılır.
    const mode: ConnectionMode = host && !room
      ? 'direct'
      : !room && isNativeApp()
        ? 'direct'
        : 'relay';
    return { mode, relay, room, host, pin };
  }, []);

  const [theme, setTheme] = useState<ThemePreference>(() => {
    const stored = localStorage.getItem(STORAGE_THEME);
    if (stored === 'system' || stored === 'amoled' || stored === 'dark' || stored === 'light') {
      return stored;
    }
    return 'system';
  });

  const [standbyTheme, setStandbyTheme] = useState<string>(() => {
    const stored = localStorage.getItem(STORAGE_STANDBY_THEME);
    return THEMES.some((item) => item.id === stored) ? stored! : 'black';
  });
  const [standbyAmoledProtection, setStandbyAmoledProtection] = useState(
    () => localStorage.getItem(STORAGE_STANDBY_AMOLED_PROTECTION) !== 'false',
  );

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const resolvedTheme: 'amoled' | 'dark' | 'light' =
    theme === 'system' ? (systemPrefersDark ? 'dark' : 'light') : theme;

  const [lang, setLang] = useState<RemoteLanguage>(() => {
    const stored = localStorage.getItem(STORAGE_LANG);
    if (stored === 'tr' || stored === 'en') return stored;
    return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')
      ? 'en'
      : 'tr';
  });

  const [deviceName, setDeviceName] = useState<string>(
    () => localStorage.getItem(STORAGE_DEVICE_NAME) || 'Android Web Kumanda',
  );

  const [savedHosts, setSavedHosts] = useState<SavedHostConnection[]>(readSavedHosts);

  const [activeConnection, setActiveConnection] = useState<SavedHostConnection | null>(() => {
    if (queryParams.pin) return null;
    const activeId = localStorage.getItem(STORAGE_ACTIVE_ID);
    return activeId ? readSavedHosts().find((host) => host.deviceId === activeId) ?? null : null;
  });
  const [pairingTarget, setPairingTarget] = useState<SavedHostConnection | null>(null);
  const [connectPanelOpen, setConnectPanelOpen] = useState(false);
  const [connectPanelAddMode, setConnectPanelAddMode] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('sounds');
  const [musicPanelOpen, setMusicPanelOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('disconnected');
  const [remoteState, setRemoteState] = useState<RemoteStateSnapshot | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [standbyActive, setStandbyActive] = useState(false);
  const standbyIdleTimerRef = useRef<number | null>(null);

  const socketRef = useRef<RemoteConnectionHandle | null>(null);
  const initialRtcSessionRef = useRef<{ pc: RTCPeerConnection; dc: RTCDataChannel } | null>(null);
  const autoPairedQueryRef = useRef(false);
  const autoFullscreenDoneRef = useRef(false);

  const screenMode = useLandscapeFullscreen();
  // Keep the screen awake the whole time the remote is open (Standby included).
  useWakeLock(true);
  const isMobile = useMemo(() => isMobileTouchDevice(), []);
  const t = useMemo(() => createTranslator(lang), [lang]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_THEME, theme);
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme);
    root.classList.toggle('dark', resolvedTheme !== 'light');

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute(
        'content',
        resolvedTheme === 'amoled' ? '#000000' : resolvedTheme === 'dark' ? '#0c0c0e' : '#f4f4f5',
      );
    }
  }, [theme, resolvedTheme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_STANDBY_THEME, standbyTheme);
  }, [standbyTheme]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_STANDBY_AMOLED_PROTECTION,
      String(standbyAmoledProtection),
    );
  }, [standbyAmoledProtection]);

  useEffect(() => {
    localStorage.setItem(STORAGE_LANG, lang);
  }, [lang]);

  useEffect(() => {
    localStorage.setItem(STORAGE_DEVICE_NAME, deviceName);
  }, [deviceName]);

  useEffect(() => {
    localStorage.setItem(STORAGE_SAVED_HOSTS, JSON.stringify(savedHosts));
  }, [savedHosts]);

  const requestPairingAgain = useCallback(
    (saved: SavedHostConnection) => {
      localStorage.removeItem(STORAGE_ACTIVE_ID);
      socketRef.current?.dispose();
      socketRef.current = null;
      initialRtcSessionRef.current?.dc.close();
      initialRtcSessionRef.current?.pc.close();
      initialRtcSessionRef.current = null;
      setActiveConnection(null);
      setRemoteState(null);
      setPairingTarget(saved);
      setConnectError(t('statusUnauthorized'));
      setConnectPanelAddMode(true);
      setConnectPanelOpen(true);
      if (isMobile) void screenMode.exit();
    },
    [isMobile, screenMode.exit, t],
  );

  // Auto enter fullscreen + landscape on Android/mobile as soon as connected
  useEffect(() => {
    if (!activeConnection) {
      autoFullscreenDoneRef.current = false;
      return;
    }
    if (!isMobile || autoFullscreenDoneRef.current) return;
    autoFullscreenDoneRef.current = true;
    void screenMode.enter();
  }, [activeConnection, isMobile, screenMode]);

  // If browser blocked auto-fullscreen because connection came from URL/auto-load without a tap,
  // enter fullscreen + landscape on the very first user tap anywhere in the connected workspace
  useEffect(() => {
    if (!activeConnection || !isMobile || !screenMode.needsGesture) return;
    const onFirstTap = () => {
      void screenMode.enter();
    };
    document.addEventListener('pointerdown', onFirstTap, { once: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onFirstTap);
    };
  }, [activeConnection, isMobile, screenMode]);

  const upsertSavedConnection = useCallback((conn: SavedHostConnection) => {
    setSavedHosts((prev) => {
      const filtered = prev.filter((item) => item.deviceId !== conn.deviceId);
      return [conn, ...filtered].slice(0, 8);
    });
    localStorage.setItem(STORAGE_ACTIVE_ID, conn.deviceId);
    setActiveConnection(conn);
    setPairingTarget(null);
    setConnectError(null);
    setConnectPanelOpen(false);
  }, []);

  const handleConnectRelay = useCallback(
    async (rawRelayUrl: string, rawRoomCode: string, pin: string) => {
      const baseUrl = normalizeBaseUrl(rawRelayUrl || getDefaultRelayUrl());
      const roomCode = normalizeRoomCode(rawRoomCode);
      if (!baseUrl) {
        setConnectError(t('errHostRequired'));
        return;
      }
      if (!roomCode) {
        setConnectError(t('errRoomCodeRequired'));
        return;
      }

      if (isMobile) {
        void screenMode.enter();
      }

      setConnecting(true);
      setConnectError(null);
      try {
        const [roomInfo, caps] = await Promise.all([
          probeAnyRoom(baseUrl, roomCode),
          checkBridgeCapabilities(baseUrl),
        ]);

        const useWsRelay =
          roomInfo?.transport === 'ws' || (!caps.webrtcAvailable && caps.wsRelayAvailable);

        if (useWsRelay) {
          const paired = await pairWithRelayHost(baseUrl, roomCode, pin, deviceName);
          const snapshot = await fetchRemoteState('relay', baseUrl, paired.token, roomCode).catch(
            () => null,
          );
          if (snapshot) setRemoteState(snapshot);

          upsertSavedConnection({
            mode: 'relay',
            transport: 'ws',
            deviceId: paired.deviceId,
            deviceName: paired.deviceName,
            baseUrl,
            roomCode: paired.roomCode || roomCode,
            token: paired.token,
            lastConnectedAt: Date.now(),
          });
          return;
        }

        const rtcSession = await establishWebRtcSession({
          baseUrl,
          roomCode,
          clientName: deviceName,
          pin,
        });
        initialRtcSessionRef.current = { pc: rtcSession.pc, dc: rtcSession.dc };
        if (rtcSession.initialState) {
          setRemoteState(rtcSession.initialState);
        }

        upsertSavedConnection({
          mode: 'relay',
          transport: 'webrtc',
          deviceId: rtcSession.deviceId,
          deviceName: rtcSession.deviceName,
          baseUrl,
          roomCode,
          token: rtcSession.pairToken,
          lastConnectedAt: Date.now(),
        });
      } catch (err) {
        setConnectError(err instanceof Error ? err.message : String(err));
        if (isMobile) {
          void screenMode.exit();
        }
      } finally {
        setConnecting(false);
      }
    },
    [deviceName, isMobile, screenMode, t, upsertSavedConnection],
  );

  const handleConnectDirect = useCallback(
    async (rawBaseUrl: string, pin: string) => {
      const baseUrl = normalizeBaseUrl(rawBaseUrl);
      if (!baseUrl) {
        setConnectError(t('errHostRequired'));
        return;
      }

      if (isMobile) {
        void screenMode.enter();
      }

      setConnecting(true);
      setConnectError(null);
      try {
        const paired = await pairWithLirHost(baseUrl, pin, deviceName);
        const snapshot = await fetchRemoteState('direct', baseUrl, paired.token).catch(() => null);
        if (snapshot) setRemoteState(snapshot);

        upsertSavedConnection({
          mode: 'direct',
          transport: 'direct',
          deviceId: paired.deviceId,
          deviceName: paired.deviceName,
          baseUrl,
          token: paired.token,
          lastConnectedAt: Date.now(),
        });
      } catch (err) {
        setConnectError(err instanceof Error ? err.message : String(err));
        if (isMobile) {
          void screenMode.exit();
        }
      } finally {
        setConnecting(false);
      }
    },
    [deviceName, isMobile, screenMode, t, upsertSavedConnection],
  );

  const handleConnectSaved = useCallback(
    async (saved: SavedHostConnection) => {
      if (isMobile) {
        void screenMode.enter();
      }

      setConnecting(true);
      setConnectError(null);
      try {
        if (saved.mode === 'relay' && saved.transport === 'webrtc') {
          const rtcSession = await establishWebRtcSession({
            baseUrl: saved.baseUrl,
            roomCode: saved.roomCode || '',
            clientName: deviceName,
            pairToken: saved.token,
          });
          initialRtcSessionRef.current = { pc: rtcSession.pc, dc: rtcSession.dc };
          if (rtcSession.initialState) {
            setRemoteState(rtcSession.initialState);
          }
          upsertSavedConnection({
            ...saved,
            deviceName: rtcSession.deviceName || saved.deviceName,
            token: rtcSession.pairToken || saved.token,
            lastConnectedAt: Date.now(),
          });
          return;
        }

        const snapshot = await fetchRemoteState(
          saved.mode,
          saved.baseUrl,
          saved.token,
          saved.roomCode,
        );
        setRemoteState(snapshot);
        upsertSavedConnection({
          ...saved,
          deviceName: snapshot.deviceName || saved.deviceName,
          lastConnectedAt: Date.now(),
        });
      } catch (err) {
        const status = (err as { status?: number })?.status;
        const message = err instanceof Error ? err.message : String(err);
        if (
          status === 401 ||
          status === 404 ||
          /pin|pair|auth|yetki|eşleştirme/i.test(message)
        ) {
          requestPairingAgain(saved);
        } else {
          setConnectError(message);
          if (isMobile) void screenMode.exit();
        }
      } finally {
        setConnecting(false);
      }
    },
    [deviceName, isMobile, requestPairingAgain, screenMode, upsertSavedConnection],
  );

  useEffect(() => {
    if (autoPairedQueryRef.current) return;
    if (queryParams.room && queryParams.pin) {
      autoPairedQueryRef.current = true;
      void handleConnectRelay(queryParams.relay, queryParams.room, queryParams.pin);
    } else if (queryParams.host && queryParams.pin) {
      autoPairedQueryRef.current = true;
      void handleConnectDirect(queryParams.host, queryParams.pin);
    }
  }, [queryParams, handleConnectRelay, handleConnectDirect]);

  useEffect(() => {
    if (!activeConnection) {
      socketRef.current?.dispose();
      socketRef.current = null;
      setSocketStatus('disconnected');
      return;
    }

    const preOpenedRtc =
      activeConnection.transport === 'webrtc' ? initialRtcSessionRef.current ?? undefined : undefined;
    initialRtcSessionRef.current = null;

    const client = createRemoteSocket({
      mode: activeConnection.mode,
      transport: activeConnection.transport || (activeConnection.mode === 'relay' ? 'webrtc' : 'direct'),
      baseUrl: activeConnection.baseUrl,
      token: activeConnection.token,
      clientName: deviceName,
      roomCode: activeConnection.roomCode,
      initialRtcSession: preOpenedRtc,
      callbacks: {
        onStatus: (status) => {
          setSocketStatus(status);
          if (status === 'unauthorized') requestPairingAgain(activeConnection);
        },
        onState: (snapshot) => {
          setRemoteState(snapshot);
        },
        onPairToken: (pairToken) => {
          setSavedHosts((prev) =>
            prev.map((item) =>
              item.deviceId === activeConnection.deviceId
                ? { ...item, token: pairToken }
                : item,
            ),
          );
        },
      },
    });

    socketRef.current = client;
    client.connect();

    if (activeConnection.transport !== 'webrtc') {
      void fetchRemoteState(
        activeConnection.mode,
        activeConnection.baseUrl,
        activeConnection.token,
        activeConnection.roomCode,
      )
        .then((snapshot) => setRemoteState(snapshot))
        .catch((err) => {
          const status = (err as { status?: number })?.status;
          if (status === 401 || status === 404) requestPairingAgain(activeConnection);
        });
    }

    return () => {
      client.dispose();
      if (socketRef.current === client) {
        socketRef.current = null;
      }
    };
  }, [activeConnection, deviceName, reconnectNonce, requestPairingAgain]);

  // Enter Standby automatically after 5 minutes without input, but only in landscape
  useEffect(() => {
    if (standbyActive) {
      if (standbyIdleTimerRef.current) window.clearTimeout(standbyIdleTimerRef.current);
      standbyIdleTimerRef.current = null;
      return;
    }

    const isLandscape = () => {
      const orientation = window.screen?.orientation?.type;
      if (orientation) return orientation.startsWith('landscape');
      return window.innerWidth > window.innerHeight;
    };

    const schedule = () => {
      if (standbyIdleTimerRef.current) window.clearTimeout(standbyIdleTimerRef.current);
      standbyIdleTimerRef.current = window.setTimeout(() => {
        if (isLandscape()) setStandbyActive(true);
      }, STANDBY_IDLE_MS);
    };

    let lastMove = 0;
    const onMove = () => {
      const stamp = Date.now();
      if (stamp - lastMove < 1000) return;
      lastMove = stamp;
      schedule();
    };

    schedule();
    window.addEventListener('pointerdown', schedule, { passive: true });
    window.addEventListener('keydown', schedule);
    window.addEventListener('touchstart', schedule, { passive: true });
    window.addEventListener('wheel', schedule, { passive: true });
    window.addEventListener('pointermove', onMove, { passive: true });

    return () => {
      if (standbyIdleTimerRef.current) window.clearTimeout(standbyIdleTimerRef.current);
      standbyIdleTimerRef.current = null;
      window.removeEventListener('pointerdown', schedule);
      window.removeEventListener('keydown', schedule);
      window.removeEventListener('touchstart', schedule);
      window.removeEventListener('wheel', schedule);
      window.removeEventListener('pointermove', onMove);
    };
  }, [standbyActive]);

  const handleDisconnect = useCallback(() => {
    socketRef.current?.dispose();
    socketRef.current = null;
    localStorage.removeItem(STORAGE_ACTIVE_ID);
    setActiveConnection(null);
    setRemoteState(null);
    setConnectError(null);
    void screenMode.exit();
  }, [screenMode]);

  const handleOpenConnectPanel = useCallback((addMode = false) => {
    setPairingTarget(null);
    setConnectPanelAddMode(addMode);
    setConnectPanelOpen(true);
  }, []);

  const handleAddConnection = useCallback(() => {
    handleDisconnect();
    handleOpenConnectPanel(true);
  }, [handleDisconnect, handleOpenConnectPanel]);

  const handleForgetSaved = useCallback((deviceId: string) => {
    setSavedHosts((prev) => prev.filter((item) => item.deviceId !== deviceId));
    if (localStorage.getItem(STORAGE_ACTIVE_ID) === deviceId) {
      localStorage.removeItem(STORAGE_ACTIVE_ID);
    }
  }, []);

  const sendCommand = useCallback(
    (action: string, payload: Record<string, unknown> = {}) => {
      socketRef.current?.sendCommand(action, payload);
    },
    [],
  );

  const handleRefreshState = useCallback(() => {
    socketRef.current?.requestState();
  }, []);

  const handleMusicSearch = useCallback(
    (provider: RemoteMusicProvider, query: string) => {
      const requestId = `music-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      sendCommand('music:search', { requestId, provider, query });
    },
    [sendCommand],
  );

  const handleMusicAdd = useCallback(
    (key: string) => {
      sendCommand('music:add', { key });
    },
    [sendCommand],
  );

  const sounds = remoteState?.sounds ?? [];
  const activePlaying = remoteState?.activePlaying ?? [];
  const hostOnline = Boolean(activeConnection) && remoteState?.hostConnected !== false;
  const masterVolume = remoteState?.routing.masterVolume ?? 1;
  const voiceEnabled = remoteState?.voiceChanger.enabled ?? false;
  const presets = remoteState?.voiceChanger.presets ?? [];
  const activePresetId = remoteState?.voiceChanger.preset ?? 'natural';

  return (
    <div className="min-h-dvh h-dvh overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] flex px-safe">
      {/* Left Vertical Rail matching Lir Desktop (borderless, floating pill dock) */}
      <aside className="w-[62px] sm:w-[74px] shrink-0 py-3.5 flex flex-col items-center justify-between">
        {/* Top Lir Logo */}
        <button
          type="button"
          onClick={() => setActiveTab('sounds')}
          title={t('soundsTab')}
          className="w-11 h-11 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center shadow-sm cursor-pointer shrink-0 hover:border-[var(--border-hover)] transition-colors"
        >
          <LirLogo className="w-6 h-6" />
        </button>

        {/* Middle Floating Vertical Pill Dock */}
        <nav
          aria-label="Lir navigation"
          className="rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 flex flex-col items-center gap-1.5 shadow-lg shadow-black/25"
        >
          <button
            type="button"
            onClick={() => setActiveTab('sounds')}
            aria-label={t('soundsTab')}
            title={t('soundsTab')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'sounds'
                ? 'bg-[var(--accent)] text-[var(--btn-primary-text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-island)]'
            }`}
          >
            <Volume2 className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('voice')}
            aria-label={t('voiceTab')}
            title={t('voiceTab')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'voice'
                ? 'bg-[var(--accent)] text-[var(--btn-primary-text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-island)]'
            }`}
          >
            <AudioLines className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('routing')}
            aria-label={t('routingTab')}
            title={t('routingTab')}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              activeTab === 'routing'
                ? 'bg-[var(--accent)] text-[var(--btn-primary-text)] shadow-sm'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-island)]'
            }`}
          >
            <SlidersHorizontal className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setStandbyActive(true)}
            aria-label={t('standbyMode')}
            title={t('standbyMode')}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-island)] transition-colors cursor-pointer"
          >
            <Moon className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => void screenMode.toggle()}
            aria-label={screenMode.isFullscreen ? t('fullscreenExit') : t('fullscreenEnter')}
            title={screenMode.isFullscreen ? t('fullscreenExit') : t('fullscreenEnter')}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-island)] transition-colors cursor-pointer"
          >
            {screenMode.isFullscreen ? (
              <Minimize2 className="w-[18px] h-[18px]" />
            ) : (
              <Maximize2 className="w-[18px] h-[18px]" />
            )}
          </button>
        </nav>

        {/* Bottom Settings Gear */}
        <button
          type="button"
          onClick={() => {
            if (activeConnection) setActiveTab('connection');
            else handleOpenConnectPanel(savedHosts.length === 0);
          }}
          aria-label={t('settingsTab')}
          title={t('settingsTab')}
          className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            activeTab === 'connection'
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--btn-primary-text)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Settings className="w-[18px] h-[18px]" />
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col h-dvh overflow-hidden">
        {/* Top Bar: Search & Stop All only */}
        <header className="relative shrink-0 px-3 sm:px-6 pt-3.5 pb-2 flex items-center justify-between gap-3">
          {/* Standby + Music, left of the search bar */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Standby Mode Button (one tap) */}
            <button
              type="button"
              onClick={() => setStandbyActive(true)}
              aria-label={t('standbyMode')}
              title={t('standbyMode')}
              className="h-11 px-3.5 rounded-full bg-[var(--accent)] text-[var(--btn-primary-text)] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer shadow-sm"
            >
              <Moon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('standbyShort')}</span>
            </button>

            {/* Music search (Spotify / YouTube) through the desktop account */}
            <button
              type="button"
              onClick={() => setMusicPanelOpen(true)}
              aria-label={t('musicTitle')}
              title={t('musicTitle')}
              className="h-11 px-3.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer hover:border-[var(--border-hover)] transition-colors"
            >
              <Music2 className="w-4 h-4" />
              <span className="hidden sm:inline">{t('musicAddShort')}</span>
            </button>
          </div>

          {/* Search Bar Pill, always centered */}
          <div
            className="absolute left-1/2 top-3.5 -translate-x-1/2"
            style={{ width: 'clamp(8rem, calc(100vw - 30rem), 28rem)' }}
          >
            <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (activeTab !== 'sounds') setActiveTab('sounds');
              }}
              placeholder={t('searchPlaceholder')}
              className="w-full h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] pl-9 pr-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t('close')}
                className="w-7 h-7 absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Stop All Button ("Durdur") */}
          <button
            type="button"
            onClick={() => sendCommand('sound:stopAll')}
            className={`h-11 px-4 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activePlaying.length > 0
                ? 'border-rose-500/50 bg-rose-600 text-white hover:bg-rose-500'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] hover:border-[var(--border-hover)]'
            }`}
          >
            <Square className="w-3 h-3 fill-current" />
            <span>{t('stop')}</span>
            {activePlaying.length > 0 && (
              <span className="font-mono text-[10px] opacity-90">({activePlaying.length})</span>
            )}
          </button>
        </header>

        {/* Scrollable Workspace Body */}
        <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-3 pb-6 space-y-4">
          {isMobile && screenMode.needsGesture && (
            <button
              type="button"
              onClick={() => void screenMode.enter()}
              className="w-full rounded-xl border border-[rgba(var(--accent-rgb),0.4)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-text)] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{t('tapLandscapeBanner')}</span>
            </button>
          )}

          {socketStatus === 'unauthorized' && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs sm:text-sm text-rose-600 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{t('statusUnauthorized')}</span>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="h-9 px-4 rounded-full bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                {t('reconnect')}
              </button>
            </div>
          )}

          {!hostOnline && socketStatus === 'connected' && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-center gap-2.5 text-xs sm:text-sm text-amber-700 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('hostOfflineWarning')}</span>
            </div>
          )}

          {!activeConnection && (
            <div className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Wifi className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{t('notConnectedTitle')}</div>
                  <div className="text-xs text-[var(--text-muted)]">{t('notConnectedDesc')}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleOpenConnectPanel(savedHosts.length === 0)}
                className="h-10 px-4 rounded-full bg-[var(--accent)] text-[var(--btn-primary-text)] text-xs font-semibold cursor-pointer shrink-0"
              >
                {t('connectNow')}
              </button>
            </div>
          )}

          {activeTab === 'sounds' && (
            <SoundPadGrid
              sounds={sounds}
              activePlaying={activePlaying}
              searchQuery={searchQuery}
              lang={lang}
              onPlaySound={(soundId) => sendCommand('sound:play', { soundId })}
              onStopSound={(soundId) => sendCommand('sound:stop', { soundId })}
              onToggleFavorite={(soundId) => sendCommand('sound:toggleFavorite', { soundId })}
              onToggleLoop={(soundId) => sendCommand('sound:toggleLoop', { soundId })}
              onVolumeChange={(soundId, volume) =>
                sendCommand('sound:volume', { soundId, volume })
              }
              onRefresh={handleRefreshState}
              t={t}
            />
          )}

          {activeTab === 'voice' && (
            <VoicePanel
              enabled={voiceEnabled}
              activePreset={activePresetId}
              presets={presets}
              masterVolume={masterVolume}
              lang={lang}
              onToggleVoice={() => sendCommand('voice:toggle')}
              onSelectPreset={(presetId) => sendCommand('voice:preset', { presetId })}
              onMasterVolumeChange={(volume) => sendCommand('master:volume', { volume })}
              t={t}
            />
          )}

          {activeTab === 'routing' && (
            <RoutingPanel
              state={remoteState}
              sounds={sounds}
              tracks={activePlaying}
              lang={lang}
              onMasterVolumeChange={(volume) => sendCommand('master:volume', { volume })}
              onStopSound={(soundId) => sendCommand('sound:stop', { soundId })}
              onStopAll={() => sendCommand('sound:stopAll')}
              onToggleLoop={(soundId) => sendCommand('sound:toggleLoop', { soundId })}
              t={t}
            />
          )}

          {activeTab === 'connection' && activeConnection && (
            <ConnectionTab
              connection={activeConnection}
              socketStatus={socketStatus}
              state={remoteState}
              theme={theme}
              resolvedTheme={resolvedTheme}
              lang={lang}
              isFullscreen={screenMode.isFullscreen}
              onToggleFullscreen={() => void screenMode.toggle()}
              onMasterVolumeChange={(volume) => sendCommand('master:volume', { volume })}
              onReconnect={() => setReconnectNonce((n) => n + 1)}
              onDisconnect={handleDisconnect}
              onAddConnection={handleAddConnection}
              onThemeChange={setTheme}
              onLanguageChange={setLang}
              t={t}
            />
          )}
        </main>
      </div>

      {standbyActive && (
        <StandbyMode
          sounds={sounds}
          activePlaying={activePlaying}
          hostOnline={hostOnline}
          lang={lang}
          themeId={standbyTheme}
          amoledProtection={standbyAmoledProtection}
          onPlaySound={(soundId) => sendCommand('sound:play', { soundId })}
          onStopSound={(soundId) => sendCommand('sound:stop', { soundId })}
          onStopAll={() => sendCommand('sound:stopAll')}
          onToggleLoop={(soundId) => sendCommand('sound:toggleLoop', { soundId })}
          onExit={() => setStandbyActive(false)}
          t={t}
        />
      )}

      {musicPanelOpen && (
        <MusicPanel
          state={remoteState?.music}
          connected={Boolean(activeConnection)}
          hostOnline={hostOnline}
          onClose={() => setMusicPanelOpen(false)}
          onSearch={handleMusicSearch}
          onAdd={handleMusicAdd}
          t={t}
        />
      )}

      {connectPanelOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--surface-canvas)]">
          <ConnectScreen
            initialMode={pairingTarget?.mode || queryParams.mode}
            initialRelayUrl={
              pairingTarget?.mode === 'relay' ? pairingTarget.baseUrl : queryParams.relay
            }
            initialRoomCode={pairingTarget?.roomCode || queryParams.room}
            initialHost={
              pairingTarget?.mode === 'direct' ? pairingTarget.baseUrl : queryParams.host
            }
            initialPin={pairingTarget ? '' : queryParams.pin}
            initialShowAdd={connectPanelAddMode || Boolean(queryParams.pin)}
            savedHosts={savedHosts}
            deviceName={deviceName}
            theme={theme}
            resolvedTheme={resolvedTheme}
            lang={lang}
            connecting={connecting}
            errorMessage={connectError}
            onDeviceNameChange={setDeviceName}
            onThemeChange={setTheme}
            onLanguageChange={setLang}
            standbyTheme={standbyTheme}
            amoledProtection={standbyAmoledProtection}
            onStandbyThemeChange={setStandbyTheme}
            onAmoledProtectionChange={setStandbyAmoledProtection}
            onConnectRelay={handleConnectRelay}
            onConnectDirect={handleConnectDirect}
            onConnectSaved={handleConnectSaved}
            onForgetSaved={handleForgetSaved}
            onClose={() => setConnectPanelOpen(false)}
            t={t}
          />
        </div>
      )}
    </div>
  );
}
