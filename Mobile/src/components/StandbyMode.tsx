import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Repeat, Smartphone, Square } from 'lucide-react';
import { RemoteLanguage, RemotePlaybackTrack, RemoteSoundSummary } from '../types';
import { TranslationKey } from '../i18n';

type StandbyPage = 'clock' | 'now' | 'pads';

const PAGES: StandbyPage[] = ['clock', 'now', 'pads'];

interface StandbyModeProps {
  sounds: RemoteSoundSummary[];
  activePlaying: RemotePlaybackTrack[];
  hostOnline: boolean;
  lang: RemoteLanguage;
  themeId: string;
  amoledProtection: boolean;
  onPlaySound: (soundId: string) => void;
  onStopSound: (soundId: string) => void;
  onStopAll: () => void;
  onToggleLoop: (soundId: string) => void;
  onExit: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${pad2(total % 60)}`;
}

interface StandbyTheme {
  id: string;
  label: Record<RemoteLanguage, string>;
  bg: string;
  fg: string;
  muted: string;
  accent: string;
  card: string;
  line: string;
  soft: string;
  playing: string;
  divider: string;
}

export const THEMES: StandbyTheme[] = [
  {
    id: 'black',
    label: { tr: 'Siyah', en: 'Black' },
    bg: '#000000',
    fg: '#ffffff',
    muted: 'rgba(255,255,255,0.55)',
    accent: '#30d158',
    card: '#161617',
    line: 'rgba(255,255,255,0.16)',
    soft: 'rgba(255,255,255,0.06)',
    playing: 'rgba(48,209,88,0.18)',
    divider: 'rgba(0,0,0,0.7)',
  },
  {
    id: 'winter',
    label: { tr: 'Mor Kış', en: 'Purple Winter' },
    bg: 'linear-gradient(150deg, #07030f 0%, #1b0f38 55%, #2b1359 100%)',
    fg: '#f0e9ff',
    muted: 'rgba(224,208,255,0.62)',
    accent: '#a78bfa',
    card: '#241247',
    line: 'rgba(196,181,253,0.26)',
    soft: 'rgba(167,139,250,0.16)',
    playing: 'rgba(167,139,250,0.3)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'sunset',
    label: { tr: 'Gün Batımı', en: 'Sunset' },
    bg: 'linear-gradient(150deg, #1b0712 0%, #43101f 45%, #8a3416 100%)',
    fg: '#ffe9d2',
    muted: 'rgba(255,214,180,0.62)',
    accent: '#ff9a4d',
    card: '#3d1524',
    line: 'rgba(253,186,116,0.26)',
    soft: 'rgba(255,154,77,0.16)',
    playing: 'rgba(255,154,77,0.28)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'ocean',
    label: { tr: 'Okyanus', en: 'Ocean' },
    bg: 'linear-gradient(150deg, #02101c 0%, #062a3f 55%, #0b4a5e 100%)',
    fg: '#dbf5ff',
    muted: 'rgba(178,230,255,0.62)',
    accent: '#38bdf8',
    card: '#0b2b3d',
    line: 'rgba(125,211,252,0.26)',
    soft: 'rgba(56,189,248,0.16)',
    playing: 'rgba(56,189,248,0.28)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'forest',
    label: { tr: 'Orman', en: 'Forest' },
    bg: 'linear-gradient(150deg, #03120a 0%, #0a2a1a 55%, #124a2c 100%)',
    fg: '#e2ffe9',
    muted: 'rgba(190,245,205,0.62)',
    accent: '#4ade80',
    card: '#10321f',
    line: 'rgba(134,239,172,0.26)',
    soft: 'rgba(74,222,128,0.14)',
    playing: 'rgba(74,222,128,0.26)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'sakura',
    label: { tr: 'Sakura', en: 'Sakura' },
    bg: 'linear-gradient(150deg, #170611 0%, #3a1128 55%, #6b2244 100%)',
    fg: '#ffe4f1',
    muted: 'rgba(255,205,228,0.62)',
    accent: '#f472b6',
    card: '#42172c',
    line: 'rgba(249,168,212,0.26)',
    soft: 'rgba(244,114,182,0.16)',
    playing: 'rgba(244,114,182,0.28)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'neon',
    label: { tr: 'Neon', en: 'Neon' },
    bg: 'linear-gradient(150deg, #04000a 0%, #12002a 55%, #24003f 100%)',
    fg: '#eafcff',
    muted: 'rgba(190,240,255,0.62)',
    accent: '#22d3ee',
    card: '#1a0730',
    line: 'rgba(103,232,249,0.26)',
    soft: 'rgba(34,211,238,0.14)',
    playing: 'rgba(34,211,238,0.26)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'midnight',
    label: { tr: 'Gece Yarısı', en: 'Midnight' },
    bg: 'linear-gradient(150deg, #04060f 0%, #0d1830 55%, #16294f 100%)',
    fg: '#e4edff',
    muted: 'rgba(196,214,255,0.62)',
    accent: '#60a5fa',
    card: '#101f3c',
    line: 'rgba(147,197,253,0.24)',
    soft: 'rgba(96,165,250,0.14)',
    playing: 'rgba(96,165,250,0.26)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'gold',
    label: { tr: 'Altın', en: 'Gold' },
    bg: 'linear-gradient(150deg, #0a0703 0%, #1d1405 55%, #33240a 100%)',
    fg: '#fff3d1',
    muted: 'rgba(253,230,170,0.62)',
    accent: '#fbbf24',
    card: '#241a08',
    line: 'rgba(252,211,77,0.24)',
    soft: 'rgba(251,191,36,0.14)',
    playing: 'rgba(251,191,36,0.26)',
    divider: 'rgba(0,0,0,0.55)',
  },
  {
    id: 'snow',
    label: { tr: 'Kar', en: 'Snow' },
    bg: 'linear-gradient(150deg, #eef2f7 0%, #ffffff 100%)',
    fg: '#0b0b12',
    muted: 'rgba(20,20,30,0.55)',
    accent: '#3b82f6',
    card: '#ffffff',
    line: 'rgba(15,20,40,0.14)',
    soft: 'rgba(15,20,40,0.05)',
    playing: 'rgba(59,130,246,0.14)',
    divider: 'rgba(15,20,40,0.12)',
  },
];

const FLIP_MS = 640;

function FlipCard({ value, small = false }: { value: string; small?: boolean }) {
  const [current, setCurrent] = useState(value);
  const [previous, setPrevious] = useState(value);
  const [flipKey, setFlipKey] = useState(0);
  const [flipping, setFlipping] = useState(false);
  const currentRef = useRef(value);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (value === currentRef.current) return;
    const old = currentRef.current;
    currentRef.current = value;
    setPrevious(old);
    setCurrent(value);
    setFlipKey((key) => key + 1);
    setFlipping(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFlipping(false), FLIP_MS);
  }, [value]);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  return (
    <div className={`sb-flip${small ? ' sb-flip-sm' : ''}`}>
      <div className="sb-flip-half sb-flip-top">
        <span>{current}</span>
      </div>
      <div className="sb-flip-half sb-flip-bottom">
        <span>{flipping ? previous : current}</span>
      </div>
      {flipping && (
        <>
          <div
            key={`t${flipKey}`}
            className="sb-flip-half sb-flip-top sb-flip-leaf sb-flip-leaf-top"
          >
            <span>{previous}</span>
          </div>
          <div
            key={`b${flipKey}`}
            className="sb-flip-half sb-flip-bottom sb-flip-leaf sb-flip-leaf-bottom"
          >
            <span>{current}</span>
          </div>
        </>
      )}
    </div>
  );
}

export function StandbyMode({
  sounds,
  activePlaying,
  hostOnline,
  lang,
  themeId,
  amoledProtection,
  onPlaySound,
  onStopSound,
  onStopAll,
  onToggleLoop,
  onExit,
  t,
}: StandbyModeProps) {
  const [now, setNow] = useState(() => new Date());
  const [page, setPage] = useState<StandbyPage>('clock');
  // AMOLED protection: the hour card slides out every minute, then the pair moves back together.
  const [clockApart, setClockApart] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window === 'undefined' ? 0 : window.innerWidth,
    h: typeof window === 'undefined' ? 0 : window.innerHeight,
  }));
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);

  const pageIndex = PAGES.indexOf(page);
  const landscape = viewport.w > viewport.h;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 500);
    return () => window.clearInterval(id);
  }, []);

  // Toggle the clock shift exactly at each minute start, forever.
  useEffect(() => {
    if (!amoledProtection) {
      setClockApart(false);
      return;
    }

    let interval: number | null = null;
    const toNextMinute = 60000 - (Date.now() % 60000);
    const timeout = window.setTimeout(() => {
      setClockApart(true);
      interval = window.setInterval(() => setClockApart((prev) => !prev), 60000);
    }, toNextMinute);
    return () => {
      window.clearTimeout(timeout);
      if (interval) window.clearInterval(interval);
    };
  }, [amoledProtection]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit();
        return;
      }
      if (e.key === 'ArrowRight') {
        setPage(PAGES[Math.min(PAGES.length - 1, pageIndex + 1)]);
      }
      if (e.key === 'ArrowLeft') {
        setPage(PAGES[Math.max(0, pageIndex - 1)]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onExit, pageIndex]);

  const activeTrackById = useMemo(() => {
    const map = new Map<string, RemotePlaybackTrack>();
    for (const track of activePlaying) map.set(track.soundId, track);
    return map;
  }, [activePlaying]);

  const tracks = useMemo(
    () => [...activePlaying].sort((a, b) => a.startedAt - b.startedAt),
    [activePlaying],
  );

  const pads = useMemo(() => {
    const ordered = [...sounds.filter((s) => s.isFavorite), ...sounds.filter((s) => !s.isFavorite)];
    return ordered.slice(0, 8);
  }, [sounds]);

  const primary = tracks[0];
  const primarySound = primary ? sounds.find((s) => s.id === primary.soundId) : undefined;

  const trackProgress = (track: RemotePlaybackTrack) => {
    const known = sounds.find((s) => s.id === track.soundId)?.duration ?? 0;
    const duration = Math.max(0.5, track.duration || known || 1);
    const raw = Math.max(0, (now.getTime() - track.startedAt) / 1000);
    const elapsed = track.loop ? raw % duration : Math.min(duration, raw);
    return {
      duration,
      elapsed,
      pct: Math.min(100, Math.max(0, (elapsed / duration) * 100)),
    };
  };

  const dateLabel = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(now);

  const weekdayLabel = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    setPage(
      dx < 0
        ? PAGES[Math.min(PAGES.length - 1, pageIndex + 1)]
        : PAGES[Math.max(0, pageIndex - 1)],
    );
  };

  const handleTapToExit = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    const start = pointerStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 60 && Math.abs(dy) < 60) onExit();
  };

  const primaryProgress = primary ? trackProgress(primary) : null;

  const palette = THEMES.find((item) => item.id === themeId) ?? THEMES[0];

  const themeVars = {
    background: palette.bg,
    '--sb-fg': palette.fg,
    '--sb-muted': palette.muted,
    '--sb-accent': palette.accent,
    '--sb-card': palette.card,
    '--sb-line': palette.line,
    '--sb-soft': palette.soft,
    '--sb-playing': palette.playing,
    '--sb-divider': palette.divider,
  } as CSSProperties;

  return (
    <div
      className="fixed inset-0 z-[120] text-[var(--sb-fg)] overflow-hidden select-none touch-none"
      style={themeVars}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerUpCapture={handleTapToExit}
      onPointerCancel={() => {
        pointerStartRef.current = null;
      }}
    >
      {!landscape ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <Smartphone className="w-10 h-10 opacity-70 animate-pulse" />
          <p className="text-sm font-medium opacity-80 max-w-xs">{t('standbyRotate')}</p>
        </div>
      ) : (
        <>
          <div
            className="absolute inset-0 flex transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]"
            style={{ width: '300%', transform: `translateX(-${pageIndex * 33.3333}%)` }}
          >
            {/* Clock page */}
            <section className="w-1/3 h-full shrink-0">
              <div className="h-full flex items-center justify-center px-4">
                <div
                  className="sb-clock flex items-center justify-center gap-[calc(var(--sb-gap)*1.8)]"
                  style={
                    { '--sb-shift': clockApart ? 'calc(var(--sb-w) * 0.03)' : '0px' } as CSSProperties
                  }
                >
                  <div className="relative sb-amoled sb-amoled-hour">
                    <span
                      className="sb-clock-label absolute left-0 right-0 whitespace-nowrap text-center"
                      style={{ color: 'var(--sb-muted)' }}
                    >
                      {dateLabel}
                    </span>
                    <FlipCard value={pad2(now.getHours())} />
                  </div>
                  <div className="relative sb-amoled sb-amoled-minute">
                    <span
                      className="sb-clock-label absolute left-0 right-0 whitespace-nowrap text-center"
                      style={{ color: 'var(--sb-muted)' }}
                    >
                      {weekdayLabel}
                    </span>
                    <FlipCard value={pad2(now.getMinutes())} />
                    <div className="absolute bottom-[3%] right-[6%]">
                      <FlipCard value={pad2(now.getSeconds())} small />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Now playing page */}
            <section className="w-1/3 h-full shrink-0">
              <div className="h-full flex flex-col justify-center px-9 py-5 gap-4">
                <div className="flex items-center justify-between gap-3">
                  <span
                    className="text-[10px] font-semibold uppercase tracking-[0.24em]"
                    style={{ color: 'var(--sb-muted)' }}
                  >
                    {t('standbyNowPlaying')}
                  </span>
                  <span className="text-[11px] font-mono" style={{ color: 'var(--sb-muted)' }}>
                    {pad2(now.getHours())}:{pad2(now.getMinutes())}
                  </span>
                </div>

                {tracks.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center">
                    <AudioLines className="w-10 h-10 opacity-40" />
                    <p className="text-sm max-w-sm" style={{ color: 'var(--sb-muted)' }}>
                      {t('noActiveTracks')}
                    </p>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 grid grid-cols-[1.2fr_0.8fr] gap-6 items-center">
                    <div className="min-w-0 space-y-3">
                      <h2 className="text-[clamp(1.1rem,4.4vh,2.4rem)] font-semibold leading-tight truncate">
                        {primarySound?.title || primary?.soundId}
                      </h2>
                      <p className="text-xs font-medium truncate" style={{ color: 'var(--sb-muted)' }}>
                        {primarySound?.category || t('nowPlaying')}
                      </p>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--sb-muted)' }}>
                          {formatClock(primaryProgress?.elapsed ?? 0)}
                        </span>
                        <div
                          className="flex-1 h-1.5 rounded-full overflow-hidden"
                          style={{ background: 'var(--sb-soft)' }}
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-200"
                            style={{
                              width: `${primaryProgress?.pct ?? 0}%`,
                              background: 'var(--sb-accent)',
                            }}
                          />
                        </div>
                        <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--sb-muted)' }}>
                          {formatClock(primaryProgress?.duration ?? 0)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 items-stretch">
                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => primary && onToggleLoop(primary.soundId)}
                          aria-label={t('loop')}
                          className="w-12 h-12 rounded-full border flex items-center justify-center cursor-pointer transition-colors"
                          style={{
                            borderColor: 'var(--sb-line)',
                            background: primary?.loop ? 'var(--sb-playing)' : 'transparent',
                          }}
                        >
                          <Repeat className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => primary && onStopSound(primary.soundId)}
                          aria-label={t('stop')}
                          className="w-16 h-16 rounded-full border flex items-center justify-center cursor-pointer transition-colors"
                          style={{ borderColor: 'var(--sb-line)', background: 'var(--sb-soft)' }}
                        >
                          <Square className="w-6 h-6 fill-current" />
                        </button>
                      </div>

                      {tracks.length > 1 && (
                        <div className="space-y-1.5">
                          {tracks.slice(1, 4).map((track) => {
                            const sound = sounds.find((s) => s.id === track.soundId);
                            const progress = trackProgress(track);
                            return (
                              <button
                                key={track.soundId}
                                type="button"
                                onClick={() => onStopSound(track.soundId)}
                                className="w-full text-left px-2.5 py-1.5 rounded-xl border cursor-pointer"
                                style={{ borderColor: 'var(--sb-line)' }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-medium truncate">
                                    {sound?.title || track.soundId}
                                  </span>
                                  <span className="text-[10px] font-mono opacity-60 shrink-0">
                                    {formatClock(progress.elapsed)}
                                  </span>
                                </div>
                                <div
                                  className="mt-1 h-1 rounded-full overflow-hidden"
                                  style={{ background: 'var(--sb-soft)' }}
                                >
                                  <div
                                    className="h-full rounded-full"
                                    style={{ width: `${progress.pct}%`, background: 'var(--sb-accent)' }}
                                  />
                                </div>
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={onStopAll}
                            className="w-full h-8 rounded-xl text-[11px] font-semibold border cursor-pointer"
                            style={{ borderColor: 'var(--sb-line)' }}
                          >
                            {t('stopAll')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Quick pads page */}
            <section className="w-1/3 h-full shrink-0">
              <div className="h-full flex flex-col px-8 py-5 gap-3">
                <div className="flex items-center justify-between gap-3">
                  <span
                    className="text-[10px] font-semibold uppercase tracking-[0.24em]"
                    style={{ color: 'var(--sb-muted)' }}
                  >
                    {t('standbyPads')}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--sb-muted)' }}>
                    {t('standbyHint')}
                  </span>
                </div>

                {pads.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center">
                    <p className="text-sm" style={{ color: 'var(--sb-muted)' }}>
                      {t('noSounds')}
                    </p>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 grid grid-cols-4 grid-rows-2 gap-2.5">
                    {pads.map((sound) => {
                      const track = activeTrackById.get(sound.id);
                      const isPlaying = Boolean(track);
                      return (
                        <button
                          key={sound.id}
                          type="button"
                          onClick={() => (isPlaying ? onStopSound(sound.id) : onPlaySound(sound.id))}
                          aria-pressed={isPlaying}
                          className="min-h-0 rounded-2xl border px-2.5 py-2 flex flex-col justify-between text-left cursor-pointer transition-colors active:scale-[0.97] active:transition-transform"
                          style={{
                            borderColor: isPlaying ? 'var(--sb-accent)' : 'var(--sb-line)',
                            background: isPlaying ? 'var(--sb-playing)' : 'var(--sb-soft)',
                          }}
                        >
                          <span className="text-[12px] font-semibold leading-tight line-clamp-2 break-words">
                            {sound.title}
                          </span>
                          <span className="flex items-center justify-between gap-1">
                            <span
                              className="text-[10px] font-mono font-semibold opacity-70"
                              style={{ color: 'var(--sb-muted)' }}
                            >
                              {sound.hotkey || t('noHotkey')}
                            </span>
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${isPlaying ? 'animate-pulse' : ''}`}
                              style={{ background: isPlaying ? 'var(--sb-accent)' : 'var(--sb-line)' }}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>

          <div className="absolute right-4 bottom-3 z-20 flex items-center gap-3 text-[9px] font-medium sm:right-6 sm:bottom-4 sm:text-[10px]" style={{ color: 'var(--sb-muted)' }}>
            <div className="flex items-center gap-1.5">
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ background: hostOnline ? 'var(--sb-accent)' : '#f43f5e' }}
              />
              <span>{hostOnline ? t('statusConnected') : t('statusDisconnected')}</span>
            </div>
            {activePlaying.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <AudioLines className="w-3 h-3" />
                {t('playingCount', { count: activePlaying.length })}
              </span>
            )}
            <div className="flex items-center gap-1.5 pl-1">
              {PAGES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  aria-label={p}
                  className={`rounded-full transition-all cursor-pointer ${
                    page === p ? 'w-4 h-1.5' : 'w-1.5 h-1.5'
                  }`}
                  style={{ background: page === p ? 'var(--sb-fg)' : 'var(--sb-line)' }}
                />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
