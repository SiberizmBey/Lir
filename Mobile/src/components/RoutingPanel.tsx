import { CSSProperties, useEffect, useState } from 'react';
import { SlidersHorizontal, Volume2, Square, Repeat, AudioLines } from 'lucide-react';
import {
  RemoteLanguage,
  RemotePlaybackTrack,
  RemoteSoundSummary,
  RemoteStateSnapshot,
} from '../types';
import { TranslationKey } from '../i18n';

interface RoutingPanelProps {
  state: RemoteStateSnapshot | null;
  sounds: RemoteSoundSummary[];
  tracks: RemotePlaybackTrack[];
  lang: RemoteLanguage;
  onMasterVolumeChange: (volume: number) => void;
  onStopSound: (soundId: string) => void;
  onStopAll: () => void;
  onToggleLoop: (soundId: string) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function RoutingPanel({
  state,
  sounds,
  tracks,
  lang,
  onMasterVolumeChange,
  onStopSound,
  onStopAll,
  onToggleLoop,
  t,
}: RoutingPanelProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (tracks.length === 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 90);
    return () => window.clearInterval(id);
  }, [tracks.length]);

  const masterVolume = state?.routing.masterVolume ?? 1;
  const masterPct = Math.round(masterVolume * 100);
  const playbackModeLabel =
    state?.routing.playbackMode === 'cutoff' ? t('playbackModeCutoff') : t('playbackModeOverlap');
  const monitorLabel = state?.routing.dualOutputEnabled
    ? t('dualOutputOn')
    : t('dualOutputOff');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[var(--accent-soft)] border border-[rgba(var(--accent-rgb),0.28)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-main)] leading-tight">
              {t('routingTab')}
            </h1>
            <p className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate mt-0.5">
              {t('routingSubtitle')}
            </p>
          </div>
        </div>

        {tracks.length > 0 && (
          <button
            type="button"
            onClick={onStopAll}
            className="h-9 px-4 rounded-full bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>{t('stopAll')}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('masterVolume')}</span>
            </span>
            <span className="text-xs font-mono font-semibold text-[var(--text-muted)] tabular-nums">
              {lang === 'tr' ? `%${masterPct}` : `${masterPct}%`}
            </span>
          </div>

          <div className="rounded-xl bg-[var(--surface-inset)] border border-[var(--border-hairline)] px-3 py-2">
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

          <div className="grid grid-cols-4 gap-2">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => onMasterVolumeChange(pct / 100)}
                className={`h-8 rounded-full border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                  masterPct === pct
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)]'
                }`}
              >
                {lang === 'tr' ? `%${pct}` : `${pct}%`}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-2.5">
          <div className="rounded-xl bg-[var(--surface-inset)] border border-[var(--border-hairline)] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">{t('outputDeviceLabel')}</span>
            <span className="text-xs font-mono font-semibold text-[var(--text-main)] truncate">
              {state?.routing.primaryDeviceLabel || '—'}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--surface-inset)] border border-[var(--border-hairline)] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">{t('playbackModeLabel')}</span>
            <span className="text-xs font-semibold text-[var(--text-main)]">
              {playbackModeLabel}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--surface-inset)] border border-[var(--border-hairline)] px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">{t('monitorLabel')}</span>
            <span className="text-xs font-semibold text-[var(--accent-text)]">{monitorLabel}</span>
          </div>
        </section>
      </div>

      <section className="space-y-2.5">
        <div className="text-xs font-semibold text-[var(--text-muted)]">
          {t('activeTracksTitle')} ({tracks.length})
        </div>

        {tracks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-card)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
            {t('noActiveTracks')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {tracks.map((track) => {
              const sound = sounds.find((s) => s.id === track.soundId);
              const duration = Math.max(0.5, track.duration || sound?.duration || 1);
              const rawElapsed = Math.max(0, (now - track.startedAt) / 1000);
              const elapsed = track.loop ? rawElapsed % duration : Math.min(duration, rawElapsed);
              const pct = Math.min(100, Math.max(0, (elapsed / duration) * 100));

              return (
                <div
                  key={track.soundId}
                  className="rounded-2xl border border-[rgba(var(--accent-rgb),0.45)] bg-[var(--surface-card)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                        <AudioLines className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">
                          {sound?.title || track.soundId}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                          {formatClock(elapsed)} / {formatClock(duration)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleLoop(track.soundId)}
                        aria-label={t('loop')}
                        className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${
                          track.loop
                            ? 'border-[rgba(var(--accent-rgb),0.5)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStopSound(track.soundId)}
                        className="h-8 px-3 rounded-full bg-rose-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>{t('stop')}</span>
                      </button>
                    </div>
                  </div>

                  <div className="h-1.5 rounded-full bg-[var(--surface-inset)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] transition-[width] duration-75"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
