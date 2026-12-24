import { CSSProperties } from 'react';
import {
  Laptop,
  RefreshCw,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Volume2,
  Radio,
  Maximize2,
  Minimize2,
  Settings,
  Smartphone,
  Plus,
} from 'lucide-react';
import {
  RemoteLanguage,
  RemoteStateSnapshot,
  SavedHostConnection,
  ThemePreference,
} from '../types';
import { SocketStatus } from '../services/lirClient';
import { TranslationKey } from '../i18n';

interface ConnectionTabProps {
  connection: SavedHostConnection;
  socketStatus: SocketStatus;
  state: RemoteStateSnapshot | null;
  theme: ThemePreference;
  resolvedTheme: 'amoled' | 'dark' | 'light';
  lang: RemoteLanguage;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onMasterVolumeChange: (volume: number) => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onAddConnection: () => void;
  onThemeChange: (theme: ThemePreference) => void;
  onLanguageChange: (lang: RemoteLanguage) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

export function ConnectionTab({
  connection,
  socketStatus,
  state,
  theme,
  resolvedTheme,
  lang,
  isFullscreen,
  onToggleFullscreen,
  onMasterVolumeChange,
  onReconnect,
  onDisconnect,
  onAddConnection,
  onThemeChange,
  onLanguageChange,
  t,
}: ConnectionTabProps) {
  const statusLabel =
    socketStatus === 'connected'
      ? t('statusConnected')
      : socketStatus === 'connecting'
        ? t('statusConnecting')
        : socketStatus === 'unauthorized'
          ? t('statusUnauthorized')
          : t('statusDisconnected');

  const statusColor =
    socketStatus === 'connected'
      ? 'text-[var(--accent-text)]'
      : socketStatus === 'connecting'
        ? 'text-amber-500'
        : 'text-rose-500';

  const masterVolume = state?.routing.masterVolume ?? 1;
  const masterPct = Math.round(masterVolume * 100);
  const playbackModeLabel =
    state?.routing.playbackMode === 'cutoff'
      ? t('playbackModeCutoff')
      : t('playbackModeOverlap');
  const outputMonitorLabel = state?.routing.dualOutputEnabled
    ? t('dualOutputOn')
    : t('dualOutputOff');

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
          <Settings className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-[var(--text-main)] leading-tight">
            {t('settingsTab')}
          </h1>
          <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
            {t('settingsSubtitle')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
        <section className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--bg-island)] border border-[var(--border-subtle)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                <Laptop className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] text-[var(--text-dim)]">{t('connectedTo')}</div>
                <div className="text-sm font-bold text-[var(--text-main)] truncate">
                  {state?.deviceName || connection.deviceName}
                </div>
                <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  {connection.mode === 'relay' && connection.roomCode
                    ? t('modeRelayBadge', { code: connection.roomCode })
                    : t('modeDirectBadge')}{' '}
                  · {connection.baseUrl.replace(/^https?:\/\//, '')}
                </div>
              </div>
            </div>

            <div className={`text-xs font-semibold flex items-center gap-1.5 shrink-0 ${statusColor}`}>
              <Radio className="w-3.5 h-3.5" />
              <span>{statusLabel}</span>
            </div>
          </div>

          {state && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inner)] px-3.5 py-2.5 space-y-1 text-xs">
              <div className="font-medium text-[var(--text-main)]">
                {playbackModeLabel} · {outputMonitorLabel}
              </div>
              {state.routing.primaryDeviceLabel && (
                <div className="font-mono text-[11px] text-[var(--text-dim)] truncate">
                  {state.routing.primaryDeviceLabel}
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inner)] px-3.5 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-muted)] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{t('masterVolume')}</span>
              </span>
              <span className="text-xs font-mono font-semibold tabular-nums text-[var(--text-main)]">
                {lang === 'tr' ? `%${masterPct}` : `${masterPct}%`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={masterPct}
              style={{ '--slider-pct': `${masterPct}%` } as CSSProperties}
              onChange={(e) => onMasterVolumeChange(Number(e.target.value) / 100)}
              className="w-full lir-slider"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={onAddConnection}
              className="h-9 px-4 rounded-full border border-[var(--accent-border)] bg-[var(--accent-subtle)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('addConnection')}</span>
            </button>

            <button
              type="button"
              onClick={onReconnect}
              className="h-9 px-4 rounded-full border border-[var(--border-input)] bg-[var(--bg-island)] hover:border-[var(--border-hover)] text-xs font-semibold text-[var(--text-main)] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t('reconnect')}</span>
            </button>

            <button
              type="button"
              onClick={onDisconnect}
              className="h-9 px-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('disconnect')}</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-card)] bg-[var(--bg-card)] p-4 space-y-3">
          {/* Theme Selection Row */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inner)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-main)]">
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

            <div className="inline-flex flex-wrap w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1 gap-1">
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
                  className={`flex-1 min-w-[72px] h-8 px-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    theme === id
                      ? 'bg-[var(--accent)] text-[var(--btn-primary-text)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {swatch ? (
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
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

          {/* Language Selection Row */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inner)] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[var(--text-main)]">
              {t('languageLabel')}
            </span>

            <div className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1 gap-1 shrink-0">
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
                  className={`h-7 px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    lang === code
                      ? 'bg-[var(--accent)] text-[var(--btn-primary-text)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Display & Fullscreen Row */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inner)] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-main)]">
                {t('displayModeTitle')}
              </div>
              <div className="text-[11px] text-[var(--text-dim)] truncate">
                {t('displayModeDesc')}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleFullscreen}
              className={`h-8 px-3.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                isFullscreen
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--btn-primary-text)]'
                  : 'border-[var(--accent-border)] bg-[var(--accent-subtle)] text-[var(--accent-text)]'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>{t('fullscreenExit')}</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>{t('fullscreenEnter')}</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
