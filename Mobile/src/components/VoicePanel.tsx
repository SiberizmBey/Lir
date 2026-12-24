import { CSSProperties } from 'react';
import { Mic, MicOff, Volume2, Sparkles } from 'lucide-react';
import { RemoteLanguage, RemoteVoicePresetInfo } from '../types';
import { TranslationKey } from '../i18n';

interface VoicePanelProps {
  enabled: boolean;
  activePreset: string;
  presets: RemoteVoicePresetInfo[];
  masterVolume: number;
  lang: RemoteLanguage;
  onToggleVoice: () => void;
  onSelectPreset: (presetId: string) => void;
  onMasterVolumeChange: (volume: number) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

export function VoicePanel({
  enabled,
  activePreset,
  presets,
  masterVolume,
  lang,
  onToggleVoice,
  onSelectPreset,
  onMasterVolumeChange,
  t,
}: VoicePanelProps) {
  const masterPct = Math.round(masterVolume * 100);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[var(--accent-soft)] border border-[rgba(var(--accent-rgb),0.28)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
          <Mic className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-main)] leading-tight">
            {t('voiceTab')}
          </h1>
          <p className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate mt-0.5">
            {t('voiceTabSubtitle')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div
          className={`rounded-2xl border p-4 flex items-center justify-between gap-4 transition-colors ${
            enabled
              ? 'border-[rgba(var(--accent-rgb),0.55)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-hairline)] bg-[var(--surface-card)]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                enabled
                  ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                  : 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {enabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{t('voiceChangerTitle')}</div>
              <div
                className={`text-xs mt-0.5 ${
                  enabled ? 'text-[var(--accent-text)] font-medium' : 'text-[var(--text-muted)]'
                }`}
              >
                {enabled ? t('voiceChangerOn') : t('voiceChangerOff')}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleVoice}
            className={`h-9 min-w-[82px] px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              enabled
                ? 'bg-[var(--accent)] text-[var(--accent-fg)]'
                : 'border border-[var(--border-strong)] bg-[var(--surface-inset)] text-[var(--text-main)]'
            }`}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Volume2 className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('masterVolume')}</span>
            </div>
            <span className="text-xs font-mono font-semibold text-[var(--text-muted)] tabular-nums">
              {lang === 'tr' ? `%${masterPct}` : `${masterPct}%`}
            </span>
          </div>
          <div className="rounded-xl bg-[var(--surface-inset)] border border-[var(--border-hairline)] px-3 py-1.5">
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
        </div>
      </div>

      <section className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
          <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          <span>{t('voicePresetsTitle')}</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {presets.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`min-h-[68px] rounded-2xl border p-3.5 text-left flex flex-col justify-between gap-1.5 active:scale-[0.98] transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[rgba(var(--accent-rgb),0.6)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span
                    className={`text-sm font-semibold truncate ${
                      isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--text-main)]'
                    }`}
                  >
                    {preset.name}
                  </span>
                </div>
                {preset.badge && (
                  <span className="text-xs font-mono text-[var(--text-muted)] truncate">
                    {preset.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
