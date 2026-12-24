import { useEffect, useState } from 'react';
import { Square, Repeat, AudioLines } from 'lucide-react';
import { RemotePlaybackTrack, RemoteSoundSummary } from '../types';
import { TranslationKey } from '../i18n';

interface NowPlayingDockProps {
  sounds: RemoteSoundSummary[];
  tracks: RemotePlaybackTrack[];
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

export function NowPlayingDock({
  sounds,
  tracks,
  onStopSound,
  onStopAll,
  onToggleLoop,
  t,
}: NowPlayingDockProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (tracks.length === 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 80);
    return () => window.clearInterval(id);
  }, [tracks.length]);

  if (tracks.length === 0) return null;

  const primary = tracks[0];
  const sound = sounds.find((s) => s.id === primary.soundId);
  const duration = Math.max(0.5, primary.duration || sound?.duration || 1);
  const rawElapsed = Math.max(0, (now - primary.startedAt) / 1000);
  const elapsed = primary.loop ? rawElapsed % duration : Math.min(duration, rawElapsed);
  const pct = Math.min(100, Math.max(0, (elapsed / duration) * 100));

  return (
    <div className="fixed bottom-16 left-0 right-0 z-30 px-3 pb-2 pointer-events-none">
      <div className="max-w-4xl mx-auto pointer-events-auto rounded-2xl border border-[rgba(var(--accent-rgb),0.4)] bg-[var(--surface-card)]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-lg">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <AudioLines className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-semibold text-[var(--text-main)] truncate">
                  {sound?.title || primary.soundId}
                </span>
                {tracks.length > 1 && (
                  <span className="text-xs font-mono text-[var(--accent-text)] shrink-0">
                    +{tracks.length - 1}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                  {formatClock(elapsed)}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width] duration-75"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-[11px] font-mono text-[var(--text-dim)] shrink-0">
                  {formatClock(duration)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleLoop(primary.soundId)}
              aria-label={t('loop')}
              className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                primary.loop
                  ? 'border-[rgba(var(--accent-rgb),0.45)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-muted)]'
              }`}
            >
              <Repeat className="w-4 h-4" />
            </button>

            {tracks.length === 1 ? (
              <button
                type="button"
                onClick={() => onStopSound(primary.soundId)}
                className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span className="whitespace-nowrap">{t('stop')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStopAll}
                className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span className="whitespace-nowrap">{t('stopAll')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
