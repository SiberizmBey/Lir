import { CSSProperties, useEffect, useMemo, useState } from 'react';
import {
  Heart,
  Repeat,
  Volume2,
  X,
  AudioLines,
  Keyboard,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';
import { RemoteLanguage, RemotePlaybackTrack, RemoteSoundSummary } from '../types';
import { TranslationKey } from '../i18n';

interface SoundPadGridProps {
  sounds: RemoteSoundSummary[];
  activePlaying: RemotePlaybackTrack[];
  searchQuery: string;
  lang: RemoteLanguage;
  onPlaySound: (soundId: string) => void;
  onStopSound: (soundId: string) => void;
  onToggleFavorite: (soundId: string) => void;
  onToggleLoop: (soundId: string) => void;
  onVolumeChange: (soundId: string, volume: number) => void;
  onRefresh: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function SoundPadGrid({
  sounds,
  activePlaying,
  searchQuery,
  lang,
  onPlaySound,
  onStopSound,
  onToggleFavorite,
  onToggleLoop,
  onVolumeChange,
  onRefresh,
  t,
}: SoundPadGridProps) {
  const [scopeTab, setScopeTab] = useState<'all' | 'favorites'>('all');
  const [activeCategory, setActiveCategory] = useState<string>('__all__');
  const [drawerSoundId, setDrawerSoundId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (activePlaying.length === 0) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 90);
    return () => window.clearInterval(id);
  }, [activePlaying.length]);

  const favoritesCount = useMemo(
    () => sounds.reduce((acc, s) => acc + (s.isFavorite ? 1 : 0), 0),
    [sounds],
  );

  const categories = useMemo(() => {
    const unique = new Set<string>();
    for (const s of sounds) {
      if (s.category) unique.add(s.category);
    }
    return Array.from(unique);
  }, [sounds]);

  const filteredSounds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sounds.filter((sound) => {
      if (scopeTab === 'favorites' && !sound.isFavorite) return false;
      if (activeCategory !== '__all__' && sound.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        sound.title.toLowerCase().includes(q) ||
        sound.category.toLowerCase().includes(q) ||
        sound.hotkey.toLowerCase().includes(q)
      );
    });
  }, [sounds, searchQuery, scopeTab, activeCategory]);

  const activeTrackById = useMemo(() => {
    const map = new Map<string, RemotePlaybackTrack>();
    for (const track of activePlaying) {
      map.set(track.soundId, track);
    }
    return map;
  }, [activePlaying]);

  const drawerSound = useMemo(
    () => (drawerSoundId ? sounds.find((s) => s.id === drawerSoundId) ?? null : null),
    [sounds, drawerSoundId],
  );

  const formatPercent = (pct: number) => (lang === 'tr' ? `%${pct}` : `${pct}%`);

  return (
    <div className="space-y-4">
      {/* Soundboard Header Row matching Lir Desktop */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
            <Volume2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-main)] leading-tight">
              {t('soundsTab')}
            </h1>
            <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
              {t('soundboardSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] p-1 gap-1">
            <button
              type="button"
              onClick={() => setScopeTab('all')}
              className={`h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                scopeTab === 'all'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              <span>{t('filterAll')}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none ${
                  scopeTab === 'all'
                    ? 'bg-black/20 text-current'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {sounds.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setScopeTab('favorites')}
              className={`h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                scopeTab === 'favorites'
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
            >
              <Heart className="w-3.5 h-3.5" />
              <span>{t('filterFavorites')}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono leading-none ${
                  scopeTab === 'favorites'
                    ? 'bg-black/20 text-current'
                    : 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {favoritesCount}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            aria-label={t('refreshSync')}
            title={t('refreshSync')}
            className="w-10 h-10 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--border-strong)] flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Category Pills Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setActiveCategory('__all__')}
          className={`h-8 px-3.5 rounded-full border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
            activeCategory === '__all__'
              ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
              : 'border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
          }`}
        >
          {t('filterAll')}
        </button>

        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            className={`h-8 px-3.5 rounded-full border text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              activeCategory === cat
                ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                : 'border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Sound Pads Grid */}
      {filteredSounds.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-card)] px-4 py-12 text-center space-y-3">
          <p className="text-sm text-[var(--text-muted)]">{t('noSounds')}</p>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-[var(--surface-subtle)] border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-main)] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{t('refreshSync')}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 min-[500px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {filteredSounds.map((sound) => {
            const track = activeTrackById.get(sound.id);
            const isPlaying = Boolean(track);
            const duration = Math.max(0.5, track?.duration || sound.duration || 1);
            const rawElapsed = track ? Math.max(0, (now - track.startedAt) / 1000) : 0;
            const elapsed = track?.loop ? rawElapsed % duration : Math.min(duration, rawElapsed);
            const progressPct = track ? Math.min(100, Math.max(0, (elapsed / duration) * 100)) : 0;
            const volPct = Math.round(sound.volume * 100);
            const activateCard = () => {
              if (isPlaying) {
                onStopSound(sound.id);
              } else {
                onPlaySound(sound.id);
              }
            };

            return (
              <article
                key={sound.id}
                role="button"
                tabIndex={0}
                aria-pressed={isPlaying}
                aria-label={`${sound.title} · ${isPlaying ? t('stop') : t('play')}`}
                onClick={activateCard}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activateCard();
                  }
                }}
                className={`relative overflow-hidden rounded-2xl border bg-[var(--surface-card)] flex flex-col justify-between cursor-pointer select-none transition-all duration-150 active:scale-[0.985] ${
                  isPlaying
                    ? 'border-[rgba(var(--accent-rgb),0.65)] shadow-lg shadow-emerald-950/20'
                    : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                }`}
              >
                {isPlaying && (
                  <>
                    <div className="pad-spotlight pointer-events-none absolute inset-0" />
                    <div className="pad-spotlight-rim pointer-events-none absolute top-0 left-0 right-0 h-[2px]" />
                  </>
                )}

                <div className="relative z-10 p-3 space-y-2.5">
                  {/* Card Top Header */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                          isPlaying
                            ? 'bg-[var(--accent-soft)] border-[rgba(var(--accent-rgb),0.4)] text-[var(--accent-text)]'
                            : 'bg-[var(--surface-subtle)] border-[var(--border-hairline)] text-[var(--text-muted)]'
                        }`}
                      >
                        <AudioLines className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[13px] font-semibold text-[var(--text-main)] truncate leading-tight">
                          {sound.title}
                        </h3>
                        <p className="text-[11px] text-[var(--text-muted)] truncate leading-tight mt-0.5">
                          {sound.category || t('soundsTab')}
                        </p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(sound.id)}
                        aria-label={t('favorite')}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          sound.isFavorite
                            ? 'text-rose-500'
                            : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        <Heart className={`w-3.5 h-3.5 ${sound.isFavorite ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleLoop(sound.id)}
                        aria-label={t('loop')}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          sound.loop
                            ? 'text-[var(--accent-text)]'
                            : 'text-[var(--text-dim)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDrawerSoundId(sound.id)}
                        aria-label={t('volume')}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-dim)] hover:text-[var(--text-main)] transition-colors cursor-pointer"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inner Recessed Hotkey & Inline Volume Box */}
                  <div
                    className="rounded-xl bg-[var(--surface-inset)] border border-[var(--border-hairline)] px-2.5 py-2 space-y-1.5"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[rgba(var(--accent-rgb),0.3)] bg-[var(--accent-soft)] text-[var(--accent-text)] text-[11px] font-mono font-semibold leading-none">
                        <Keyboard className="w-3 h-3 shrink-0" />
                        <span>{sound.hotkey || t('noHotkey')}</span>
                      </span>

                      <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                        {isPlaying ? formatDuration(elapsed) : formatDuration(sound.duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Volume2 className="w-3.5 h-3.5 text-[var(--text-dim)] shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volPct}
                        aria-label={`${sound.title} ${t('volume')}`}
                        style={{ '--slider-pct': `${volPct}%` } as CSSProperties}
                        onChange={(e) => onVolumeChange(sound.id, Number(e.target.value) / 100)}
                        className="lir-slider flex-1 min-w-0"
                      />
                      <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums w-8 text-right shrink-0">
                        {formatPercent(volPct)}
                      </span>
                    </div>
                  </div>

                  {/* Card Footer: Status Dot */}
                  <div className="flex items-center gap-1.5 min-w-0 pt-0.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 bg-[var(--accent)] ${
                        isPlaying ? 'animate-pulse' : ''
                      }`}
                    />
                    <span className="text-[11px] font-medium text-[var(--text-muted)] truncate">
                      {isPlaying ? t('playing') : t('ready')}
                    </span>
                  </div>
                </div>

                {isPlaying && (
                  <div className="relative z-10 h-[3px] w-full bg-[var(--surface-subtle)]">
                    <div
                      className="h-full bg-[var(--accent)] transition-[width] duration-75"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Precision Volume & Control Modal */}
      {drawerSound && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDrawerSoundId(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-5 pb-7 sm:pb-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                  <AudioLines className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{drawerSound.title}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {drawerSound.category} ·{' '}
                    <span className="font-mono font-semibold text-[var(--text-main)]">
                      {formatPercent(Math.round(drawerSound.volume * 100))}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDrawerSoundId(null)}
                aria-label={t('close')}
                className="w-10 h-10 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(drawerSound.volume * 100)}
              style={{ '--slider-pct': `${Math.round(drawerSound.volume * 100)}%` } as CSSProperties}
              onChange={(e) => onVolumeChange(drawerSound.id, Number(e.target.value) / 100)}
              className="w-full touch-slider"
            />

            <div className="grid grid-cols-4 gap-2">
              {[25, 50, 75, 100].map((pct) => {
                const active = Math.round(drawerSound.volume * 100) === pct;
                return (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onVolumeChange(drawerSound.id, pct / 100)}
                    className={`h-10 rounded-xl border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-inset)] text-[var(--text-muted)]'
                    }`}
                  >
                    {formatPercent(pct)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
