import { useEffect, useRef, useState } from 'react';
import {
  Wifi,
  Search,
  Lock,
  Unlock,
  Smartphone,
  Laptop,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Plus,
  Monitor,
  Moon,
  Sun,
  Loader2,
  Square,
  Globe,
  ChevronDown,
  AlertTriangle,
  Settings,
  X,
} from 'lucide-react';
import {
  BridgeCapabilities,
  ConnectionMode,
  DiscoveredHost,
  RelayRoomInfo,
  RemoteLanguage,
  SavedHostConnection,
  ThemePreference,
} from '../types';
import {
  checkBridgeCapabilities,
  detectDefaultSubnetPrefix,
  getDefaultRelayUrl,
  isMixedContentBlocked,
  isNativeApp,
  normalizeBaseUrl,
  normalizeRoomCode,
  probeAnyRoom,
  probeLirHost,
  scanLanForLirHosts,
} from '../services/lirClient';
import { TranslationKey } from '../i18n';
import { LirLogo } from './LirLogo';
import { THEMES } from './StandbyMode';

interface ConnectScreenProps {
  initialMode: ConnectionMode;
  initialRelayUrl: string;
  initialRoomCode: string;
  initialHost: string;
  initialPin: string;
  initialShowAdd: boolean;
  savedHosts: SavedHostConnection[];
  deviceName: string;
  theme: ThemePreference;
  resolvedTheme: 'amoled' | 'dark' | 'light';
  lang: RemoteLanguage;
  connecting: boolean;
  errorMessage: string | null;
  onDeviceNameChange: (name: string) => void;
  onThemeChange: (theme: ThemePreference) => void;
  onLanguageChange: (lang: RemoteLanguage) => void;
  standbyTheme: string;
  amoledProtection: boolean;
  onStandbyThemeChange: (themeId: string) => void;
  onAmoledProtectionChange: (enabled: boolean) => void;
  onConnectRelay: (relayUrl: string, roomCode: string, pin: string) => Promise<void>;
  onConnectDirect: (baseUrl: string, pin: string) => Promise<void>;
  onConnectSaved: (saved: SavedHostConnection) => Promise<void>;
  onForgetSaved: (deviceId: string) => void;
  onClose?: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

export function ConnectScreen({
  initialMode,
  initialRelayUrl,
  initialRoomCode,
  initialHost,
  initialPin,
  initialShowAdd,
  savedHosts,
  deviceName,
  theme,
  resolvedTheme,
  lang,
  connecting,
  errorMessage,
  onDeviceNameChange,
  onThemeChange,
  onLanguageChange,
  standbyTheme,
  amoledProtection,
  onStandbyThemeChange,
  onAmoledProtectionChange,
  onConnectRelay,
  onConnectDirect,
  onConnectSaved,
  onForgetSaved,
  onClose,
  t,
}: ConnectScreenProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(initialShowAdd);
  const [mode, setMode] = useState<ConnectionMode>(initialMode);
  const [relayUrl, setRelayUrl] = useState(() => initialRelayUrl || getDefaultRelayUrl());
  const [showRelayAdvanced, setShowRelayAdvanced] = useState(false);
  const [bridgeCaps, setBridgeCaps] = useState<BridgeCapabilities | null>(null);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [roomInfo, setRoomInfo] = useState<RelayRoomInfo | null>(null);

  const [hostInput, setHostInput] = useState(initialHost);
  const [pinInput, setPinInput] = useState(initialPin);
  const [subnetPrefix, setSubnetPrefix] = useState(() => detectDefaultSubnetPrefix());
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<{ done: number; total: number } | null>(
    null,
  );
  const [discoveredHosts, setDiscoveredHosts] = useState<DiscoveredHost[]>([]);
  const [selectedHostInfo, setSelectedHostInfo] = useState<DiscoveredHost | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const scanAbortRef = useRef<AbortController | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const isHttpsPage =
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    !isNativeApp();

  useEffect(() => {
    if (mode !== 'relay') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkBridgeCapabilities(relayUrl).then((caps) => {
        if (!cancelled) setBridgeCaps(caps);
      });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, relayUrl]);

  useEffect(() => {
    if (mode !== 'relay') return;
    const cleanCode = normalizeRoomCode(roomCode);
    if (cleanCode.length < 4) {
      setRoomInfo(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void probeAnyRoom(relayUrl, cleanCode).then((info) => {
        if (!cancelled) setRoomInfo(info);
      });
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, relayUrl, roomCode]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  // APK'da yerel ağ sekmesi açılınca cihazları kendiliğinden ara.
  const didAutoScanRef = useRef(false);
  useEffect(() => {
    if (didAutoScanRef.current) return;
    if (!addOpen || mode !== 'direct' || !isNativeApp()) return;
    didAutoScanRef.current = true;
    void handleToggleScan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addOpen, mode]);

  const handleToggleScan = async () => {
    if (scanning) {
      scanAbortRef.current?.abort();
      setScanning(false);
      return;
    }

    setLocalError(null);
    setDiscoveredHosts([]);
    setScanProgress({ done: 0, total: 254 });
    setScanning(true);

    const controller = new AbortController();
    scanAbortRef.current = controller;

    try {
      await scanLanForLirHosts(
        subnetPrefix,
        3000,
        (done, total) => setScanProgress({ done, total }),
        (host) => {
          setDiscoveredHosts((prev) => {
            if (prev.some((item) => item.deviceId === host.deviceId)) return prev;
            return [...prev, host];
          });
        },
        controller.signal,
      );
    } finally {
      setScanning(false);
    }
  };

  const handlePickDiscoveredHost = async (host: DiscoveredHost) => {
    setHostInput(host.baseUrl);
    setSelectedHostInfo(host);
    setLocalError(null);

    if (!host.authRequired) {
      await onConnectDirect(host.baseUrl, '');
      return;
    }

    pinInputRef.current?.focus();
  };

  const handleRelaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const normalizedRelay = normalizeBaseUrl(relayUrl);
    if (!normalizedRelay) {
      setLocalError(t('errHostRequired'));
      return;
    }

    const cleanCode = normalizeRoomCode(roomCode);
    if (!cleanCode) {
      setLocalError(t('errRoomCodeRequired'));
      return;
    }

    const latestRoomInfo =
      roomInfo?.roomCode === cleanCode
        ? roomInfo
        : await probeAnyRoom(normalizedRelay, cleanCode);
    if (latestRoomInfo) setRoomInfo(latestRoomInfo);

    const pinRequired = latestRoomInfo ? latestRoomInfo.requirePin : true;
    if (pinRequired && !pinInput.trim()) {
      setLocalError(t('errPinRequired'));
      pinInputRef.current?.focus();
      return;
    }

    await onConnectRelay(normalizedRelay, cleanCode, pinInput.trim());
  };

  const handleDirectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const normalized = normalizeBaseUrl(hostInput);
    if (!normalized) {
      setLocalError(t('errHostRequired'));
      return;
    }
    if (isMixedContentBlocked(normalized)) {
      setLocalError(t('mixedContentWarning'));
      return;
    }

    let info = selectedHostInfo;
    if (!info || info.baseUrl !== normalized) {
      info = await probeLirHost(normalized, 1500);
      if (info) setSelectedHostInfo(info);
    }

    const pinRequired = info ? info.authRequired : true;
    if (pinRequired && !pinInput.trim()) {
      setLocalError(t('errPinRequired'));
      pinInputRef.current?.focus();
      return;
    }

    await onConnectDirect(normalized, pinInput.trim());
  };

  const displayError = localError || errorMessage;
  const scanPct =
    scanProgress && scanProgress.total > 0
      ? Math.min(100, Math.round((scanProgress.done / scanProgress.total) * 100))
      : 0;

  const bridgeUnreachable =
    bridgeCaps !== null && !bridgeCaps.webrtcAvailable && !bridgeCaps.wsRelayAvailable;
  const isMemoryFallback =
    bridgeCaps !== null &&
    bridgeCaps.webrtcAvailable &&
    !bridgeCaps.wsRelayAvailable &&
    bridgeCaps.webrtcStorage === 'memory';

  return (
    <div className="min-h-dvh bg-[var(--surface-canvas)] text-[var(--text-main)] px-4 py-5 sm:py-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-hairline)] flex items-center justify-center shadow-sm">
              <LirLogo className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">{t('appName')}</h1>
              <p className="text-xs sm:text-sm text-[var(--text-muted)]">{t('connectTitle')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="w-10 h-10 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center justify-center cursor-pointer"
                aria-label={t('close')}
                title={t('close')}
              >
                <X className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-h-[42px] px-4 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('settingsTab')}</span>
            </button>
          </div>
        </header>

        <p className="text-sm text-[var(--text-muted)] max-w-2xl">{t('connectSubtitle')}</p>

        {displayError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300"
          >
            {displayError}
          </div>
        )}

        {savedHosts.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
              {t('savedDevices')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {savedHosts.map((saved) => (
                <div
                  key={`${saved.mode}-${saved.deviceId}`}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3"
                >
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void onConnectSaved(saved)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left min-h-[44px] cursor-pointer disabled:opacity-50"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                      <Laptop className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">{saved.deviceName}</div>
                      <div className="text-xs font-mono text-[var(--text-muted)] truncate">
                        {saved.mode === 'relay' && saved.roomCode
                          ? `${saved.roomCode} · ${saved.baseUrl.replace(/^https?:\/\//, '')}`
                          : saved.baseUrl.replace(/^https?:\/\//, '')}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onForgetSaved(saved.deviceId)}
                    aria-label={t('forget')}
                    title={t('forget')}
                    className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)] hover:text-rose-500 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {!addOpen && (
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              setAddOpen(true);
            }}
            className="w-full min-h-[60px] rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-card)] px-4 py-3 flex items-center gap-3 text-left hover:border-[var(--accent)] transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Plus className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--text-main)] truncate">
                {t('addConnection')}
              </div>
              <div className="text-xs text-[var(--text-muted)]">{t('addConnectionDesc')}</div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          </button>
        )}

        {addOpen && savedHosts.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setAddOpen(false);
              setLocalError(null);
            }}
            className="min-h-[40px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('backToDevices')}</span>
          </button>
        )}

        {addOpen && (
          <>
        <div className="inline-flex flex-wrap gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('relay');
              setLocalError(null);
            }}
            className={`min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
              mode === 'relay'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>{t('modeRelayTab')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode('direct');
              setLocalError(null);
            }}
            className={`min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
              mode === 'direct'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            <Wifi className="w-4 h-4" />
            <span>{t('modeDirectTab')}</span>
          </button>
        </div>

        {mode === 'relay' ? (
          <form
            onSubmit={(e) => void handleRelaySubmit(e)}
            className="max-w-xl rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 sm:p-6 space-y-4"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-[var(--accent-text)]" />
                <h2 className="text-sm sm:text-base font-semibold">{t('relayCardTitle')}</h2>
              </div>
              <p className="text-xs text-[var(--text-muted)]">{t('relayCardDesc')}</p>
            </div>

            {bridgeUnreachable && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t('relayOfflineNotice')}</span>
              </div>
            )}

            {isMemoryFallback && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t('vercelMemoryWarning')}</span>
              </div>
            )}

            <label className="block">
              <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                {t('roomCodeLabel')}
              </span>
              <input
                type="text"
                autoCapitalize="characters"
                autoCorrect="off"
                maxLength={12}
                value={roomCode}
                onChange={(e) => setRoomCode(normalizeRoomCode(e.target.value))}
                placeholder={t('roomCodePlaceholder')}
                className="w-full min-h-[48px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-lg font-mono font-bold tracking-[0.22em] uppercase text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            {roomInfo && (
              <div className="rounded-xl border border-[rgba(var(--accent-rgb),0.35)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-text)] flex items-center justify-between gap-2">
                <span className="font-semibold truncate">
                  {roomInfo.deviceName} · {t('soundCount', { count: roomInfo.soundCount })}
                </span>
                {roomInfo.requirePin ? (
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                )}
              </div>
            )}

            {roomInfo && !roomInfo.requirePin ? (
              <div className="rounded-xl border border-[rgba(var(--accent-rgb),0.3)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-text)]">
                {t('pinNotRequired')}
              </div>
            ) : (
              <label className="block">
                <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                  {t('pinLabel')}
                </span>
                <input
                  ref={pinInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder={t('pinPlaceholder')}
                  className="w-full min-h-[48px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-base font-mono tracking-[0.25em] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
                />
              </label>
            )}

            <label className="block">
              <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                {t('deviceNameLabel')}
              </span>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => onDeviceNameChange(e.target.value)}
                placeholder={t('deviceNamePlaceholder')}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>

            <div>
              <button
                type="button"
                onClick={() => setShowRelayAdvanced((v) => !v)}
                className="min-h-[40px] text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center gap-1.5 cursor-pointer"
              >
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showRelayAdvanced ? 'rotate-180' : ''}`}
                />
                <span>{t('relayUrlLabel')}</span>
              </button>

              {showRelayAdvanced && (
                <input
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={relayUrl}
                  onChange={(e) => setRelayUrl(e.target.value)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-xs font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={connecting}
              className="w-full min-h-[48px] rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60 cursor-pointer"
            >
              {connecting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{t('connecting')}</span>
                </>
              ) : (
                <>
                  <span>{t('connectButton')}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            {isHttpsPage && (
              <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t('mixedContentWarning')}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {!isHttpsPage && (
                <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center gap-2.5">
                    <Search className="w-4 h-4 text-[var(--accent-text)]" />
                    <h2 className="text-sm font-semibold">{t('lanDiscoveryTitle')}</h2>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <label className="flex-1 block">
                      <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                        {t('subnetLabel')}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={subnetPrefix}
                        onChange={(e) => setSubnetPrefix(e.target.value)}
                        placeholder="192.168.1"
                        className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-sm font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </label>

                    <div className="sm:self-end">
                      <button
                        type="button"
                        onClick={() => void handleToggleScan()}
                        className={`w-full sm:w-auto min-h-[44px] px-5 rounded-full text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                          scanning
                            ? 'bg-rose-600 text-white'
                            : 'bg-[var(--accent)] text-[var(--accent-fg)]'
                        }`}
                      >
                        {scanning ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>{t('stopScan')}</span>
                          </>
                        ) : (
                          <>
                            <Search className="w-4 h-4" />
                            <span>{t('scanButton')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {scanning && scanProgress && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                        <span>
                          {t('scanningProgress', {
                            done: scanProgress.done,
                            total: scanProgress.total,
                          })}
                        </span>
                        <span className="font-mono">{scanPct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--surface-inset)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] transition-[width] duration-150"
                          style={{ width: `${scanPct}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-dim)]">
                      {t('foundHosts')}
                    </div>

                    {discoveredHosts.length === 0 ? (
                      <p className="text-xs leading-relaxed text-[var(--text-muted)] rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-inset)] p-3.5">
                        {t('noHostsFound')}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {discoveredHosts.map((host) => (
                          <button
                            key={host.deviceId}
                            type="button"
                            onClick={() => void handlePickDiscoveredHost(host)}
                            className="w-full min-h-[56px] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-inset)] hover:border-[var(--accent)] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold truncate">
                                  {host.deviceName}
                                </span>
                                {host.authRequired ? (
                                  <Lock className="w-3.5 h-3.5 text-[var(--text-dim)] shrink-0" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                                )}
                              </div>
                              <div className="text-xs font-mono text-[var(--text-muted)] truncate mt-0.5">
                                {host.baseUrl.replace(/^https?:\/\//, '')} ·{' '}
                                {t('soundCount', { count: host.soundCount })} · {host.latencyMs}ms
                              </div>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              )}

              <form
                onSubmit={(e) => void handleDirectSubmit(e)}
                className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-[var(--accent-text)]" />
                  <h2 className="text-sm font-semibold">{t('manualConnectTitle')}</h2>
                </div>

                <label className="block">
                  <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    {t('hostUrlLabel')}
                  </span>
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={hostInput}
                    onChange={(e) => {
                      setHostInput(e.target.value);
                      setSelectedHostInfo(null);
                    }}
                    placeholder={t('hostUrlPlaceholder')}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-sm font-mono text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </label>

                {selectedHostInfo && !selectedHostInfo.authRequired ? (
                  <div className="rounded-xl border border-[rgba(var(--accent-rgb),0.3)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-text)]">
                    {t('pinNotRequired')}
                  </div>
                ) : (
                  <label className="block">
                    <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      {t('pinLabel')}
                    </span>
                    <input
                      ref={pinInputRef}
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/[^\d]/g, ''))}
                      placeholder={t('pinPlaceholder')}
                      className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-base font-mono tracking-[0.25em] text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </label>
                )}

                <label className="block">
                  <span className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                    {t('deviceNameLabel')}
                  </span>
                  <input
                    type="text"
                    value={deviceName}
                    onChange={(e) => onDeviceNameChange(e.target.value)}
                    placeholder={t('deviceNamePlaceholder')}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </label>

                <button
                  type="submit"
                  disabled={connecting}
                  className="w-full min-h-[48px] rounded-full bg-[var(--accent)] text-[var(--accent-fg)] text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60 cursor-pointer"
                >
                  {connecting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t('connecting')}</span>
                    </>
                  ) : (
                    <>
                      <span>{t('connectButton')}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
          </>
        )}
      </div>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center overflow-y-auto p-0 sm:p-4 backdrop-blur-xs"
          style={{ backgroundColor: 'var(--modal-backdrop)' }}
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-h-[90dvh] overflow-y-auto sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--border-strong)] p-5 pb-7 sm:pb-5 space-y-5 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-modal)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center">
                  <Settings className="w-4 h-4" />
                </div>
                <h2 className="text-base font-bold text-[var(--text-main)]">{t('settingsTab')}</h2>
              </div>

              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label={t('close')}
                className="w-9 h-9 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-inset)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-muted)]">
                {t('standbySettings')}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {THEMES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onStandbyThemeChange(item.id)}
                    aria-pressed={standbyTheme === item.id}
                    className={`h-9 min-w-0 px-3 rounded-full border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      standbyTheme === item.id
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                      style={{ background: item.bg }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label[lang]}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-inset)] px-3 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--text-main)]">
                    {t('standbyAmoledProtection')}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {t('standbyAmoledProtectionDesc')}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={amoledProtection}
                  aria-label={t('standbyAmoledProtection')}
                  onClick={() => onAmoledProtectionChange(!amoledProtection)}
                  className={`relative w-10 h-6 rounded-full shrink-0 transition-colors cursor-pointer ${
                    amoledProtection ? 'bg-[var(--accent)]' : 'bg-[var(--bg-island)]'
                  }`}
                >
                  <span
                    className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                      amoledProtection ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-muted)]">
                  {t('themeLabel')}
                </span>
                {theme === 'system' && (
                  <span className="text-[11px] font-mono text-[var(--accent-text)]">
                    {resolvedTheme === 'light'
                      ? t('systemFollowingLight')
                      : t('systemFollowingDark')}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'system', icon: Monitor, label: t('themeSystem'), swatch: null },
                    { id: 'amoled', icon: Smartphone, label: t('themeAmoled'), swatch: '#000000' },
                    { id: 'dark', icon: Moon, label: t('themeDark'), swatch: '#0c0c0e' },
                    { id: 'light', icon: Sun, label: t('themeLight'), swatch: '#f4f4f5' },
                  ] as const
                ).map(({ id, icon: Icon, label, swatch }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onThemeChange(id)}
                    className={`h-10 px-3 rounded-full border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      theme === id
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    {swatch ? (
                      <span
                        className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: swatch }}
                        aria-hidden="true"
                      />
                    ) : (
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-muted)]">
                {t('languageLabel')}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { code: 'tr', label: 'Türkçe' },
                    { code: 'en', label: 'English' },
                  ] as const
                ).map(({ code, label }) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onLanguageChange(code)}
                    className={`h-10 px-3 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                      lang === code
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="block text-xs font-semibold text-[var(--text-muted)] mb-1.5">
                {t('deviceNameLabel')}
              </span>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => onDeviceNameChange(e.target.value)}
                placeholder={t('deviceNamePlaceholder')}
                className="w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-3.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--accent)]"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
