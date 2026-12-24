import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Music2, Plus, Search, X } from 'lucide-react';
import { RemoteMusicProvider, RemoteMusicState } from '../types';
import { TranslationKey } from '../i18n';

interface MusicPanelProps {
  state: RemoteMusicState | undefined;
  connected: boolean;
  hostOnline: boolean;
  onClose: () => void;
  onSearch: (provider: RemoteMusicProvider, query: string) => void;
  onAdd: (key: string) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--';
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

const PROVIDERS: Array<{ id: RemoteMusicProvider; labelKey: TranslationKey }> = [
  { id: 'spotify', labelKey: 'musicSpotify' },
  { id: 'youtube', labelKey: 'musicYouTube' },
];

export function MusicPanel({
  state,
  connected,
  hostOnline,
  onClose,
  onSearch,
  onAdd,
  t,
}: MusicPanelProps) {
  const [provider, setProvider] = useState<RemoteMusicProvider>(
    state?.provider === 'youtube' ? 'youtube' : 'spotify',
  );
  const [query, setQuery] = useState('');
  const lastRequestRef = useRef('');

  useEffect(() => {
    if (!state?.results.length) return;
    lastRequestRef.current = state.requestId;
  }, [state?.requestId, state?.results.length]);

  const sending = !connected || !hostOnline;
  const searching = state?.status === 'searching';
  const adding = state?.status === 'adding';
  const results = state?.results ?? [];
  const canSearch = query.trim().length > 0 && !searching && !adding && !sending;

  const submit = () => {
    if (!canSearch) return;
    onSearch(provider, query.trim());
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-6">
      <div className="w-full sm:max-w-2xl max-h-[88dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[var(--border-card)] bg-[var(--bg-modal)] text-[var(--text-primary)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Music2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{t('musicTitle')}</div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {t('musicSubtitle')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="w-9 h-9 rounded-full border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 py-3 space-y-2.5 shrink-0">
          <div className="flex gap-1.5">
            {PROVIDERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setProvider(item.id)}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                  provider === item.id
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--btn-primary-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]'
                }`}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <div className="flex-1 min-w-0 relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-dim)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submit();
                }}
                placeholder={t('musicQueryPlaceholder')}
                className="w-full h-11 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-input)] pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-dim)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={!canSearch}
              className="h-11 px-4 rounded-full bg-[var(--accent)] text-[var(--btn-primary-text)] text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {t('musicSearch')}
            </button>
          </div>

          {sending && (
            <div className="flex items-center gap-2 text-[11px] text-amber-600 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{t('musicNotConnected')}</span>
            </div>
          )}

          {state?.status === 'error' && state.error && (
            <div className="flex items-center gap-2 text-[11px] text-rose-600 dark:text-rose-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">{state.error}</span>
            </div>
          )}

          {state?.status === 'ready' && state.addedTitle && (
            <div className="flex items-center gap-2 text-[11px] text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="break-words">
                {t('musicAdded', { title: state.addedTitle })}
              </span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-2">
          {(searching || adding) && (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{searching ? t('musicSearching') : t('musicAdding')}</span>
            </div>
          )}

          {!searching && !adding && results.length === 0 && state?.query && (
            <div className="py-6 text-center text-xs text-[var(--text-muted)]">
              {t('musicEmpty')}
            </div>
          )}

          {!searching &&
            !adding &&
            results.map((item) => (
              <div
                key={item.key}
                className="flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5"
              >
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    className="w-11 h-11 rounded-xl object-cover shrink-0"
                    loading="lazy"
                  />
                ) : (
                  <span className="w-11 h-11 rounded-xl bg-[var(--bg-island)] flex items-center justify-center shrink-0">
                    <Music2 className="w-4 h-4 text-[var(--text-dim)]" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{item.title}</div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {item.subtitle}
                  </div>
                </div>
                <span className="text-[10px] font-mono text-[var(--text-dim)] shrink-0">
                  {formatDuration(item.durationSec)}
                </span>
                <button
                  type="button"
                  onClick={() => onAdd(item.key)}
                  disabled={sending || searching || adding}
                  aria-label={t('musicAdd')}
                  title={t('musicAdd')}
                  className="h-9 px-3 rounded-full bg-[var(--accent)] text-[var(--btn-primary-text)] text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('musicAdd')}</span>
                </button>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
