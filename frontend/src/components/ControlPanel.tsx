import {
  Paintbrush,
  Move3d,
  Sun,
  Key,
  Zap,
  ChevronDown,
  ChevronUp,
  Sparkles,
  MessageSquarePlus,
  Server,
} from 'lucide-react'
import { useState } from 'react'
import type { BackendHealth, SwapSettings } from '../types'

interface ControlPanelProps {
  settings: SwapSettings
  setSettings: React.Dispatch<React.SetStateAction<SwapSettings>>
  backendHealth: BackendHealth
  canProcess: boolean
  onProcess: () => void
}

const PROMPT_PRESETS = [
  {
    label: '🌅 Golden Hour',
    value: 'Warm golden hour lighting, enhance natural glow and skin radiance',
  },
  {
    label: '✨ Radiant Glow',
    value: 'Fairer radiant skin tone, soft focus texture, smooth portrait lighting',
  },
  {
    label: '🔍 Sharp HD Detail',
    value: 'Crisp ultra-HD details, clean sharp beard edges, realistic eye clarity',
  },
  {
    label: '💜 Romantic Cinema',
    value: 'Soft romantic cinematic color grading, gentle shadows, warm embrace tone',
  },
  {
    label: '📸 Editorial Mood',
    value: 'High-contrast editorial lighting, deep shadows, dramatic mood',
  },
  {
    label: '🎨 Vivid Colors',
    value: 'Rich vibrant colors, saturated clothing hues, vivid scenery',
  },
]

function Toggle({
  active,
  label,
  onToggle,
}: {
  active: boolean
  label: string
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      className={`toggle-track ${active ? 'active' : ''}`}
      onClick={onToggle}
      role="switch"
      aria-checked={active}
      aria-label={label}
    >
      <div className="toggle-thumb" />
    </button>
  )
}

export default function ControlPanel({
  settings,
  setSettings,
  backendHealth,
  canProcess,
  onProcess,
}: ControlPanelProps) {
  const [showAdvanced, setShowAdvanced] = useState(false)

  const toggles = [
    {
      key: 'skinToneMatching' as const,
      label: 'Skin Tone Matching',
      description: 'Masked CIELAB Reinhard color transfer for seamless skin blending',
      icon: <Paintbrush className="w-4 h-4" />,
      color: '#ec4899',
    },
    {
      key: 'bodyProportionMatching' as const,
      label: 'Body Proportion Matching',
      description: 'Calibrates neck-to-shoulder silhouette transitions naturally',
      icon: <Move3d className="w-4 h-4" />,
      color: '#8b5cf6',
    },
    {
      key: 'lightingHarmonization' as const,
      label: 'Lighting Harmonization',
      description: 'Matches brightness and contrast to the target scene (HSV)',
      icon: <Sun className="w-4 h-4" />,
      color: '#f59e0b',
    },
  ]

  return (
    <div className="glass-card p-6 animate-fade-in-up space-y-6">
      {/* Processing Toggles */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Zap className="w-5 h-5 text-[var(--color-uv-start)]" />
          <h3
            className="text-lg font-semibold"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            AI Pipeline Harmonization Controls
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {toggles.map((t) => (
            <div
              key={t.key}
              className="flex items-start gap-3 p-3.5 rounded-xl bg-[rgba(99,102,241,0.05)] border border-[rgba(99,102,241,0.1)] hover:border-[rgba(99,102,241,0.25)] transition-colors"
            >
              <div
                className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                style={{ background: `${t.color}18`, color: t.color }}
              >
                {t.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-sm font-medium text-[var(--color-snow)] truncate">
                    {t.label}
                  </p>
                  <Toggle
                    active={settings[t.key]}
                    label={t.label}
                    onToggle={() =>
                      setSettings((prev) => ({
                        ...prev,
                        [t.key]: !prev[t.key],
                      }))
                    }
                  />
                </div>
                <p className="text-xs text-[var(--color-ghost)] leading-relaxed">
                  {t.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Prompt Stylization */}
      <div className="border-t border-[rgba(99,102,241,0.12)] pt-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-[var(--color-plasma-start)]" />
            <h4
              className="text-sm font-semibold text-[var(--color-snow)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Prompt Stylization & Custom Changes (Optional)
            </h4>
          </div>
          <span className="text-xs text-[var(--color-ghost)]">
            Warmth, soft skin glow, crisp HD detail, editorial contrast, or vivid color
          </span>
        </div>

        <div className="relative">
          <textarea
            rows={2}
            value={settings.customPrompt}
            onChange={(e) =>
              setSettings((prev) => ({ ...prev, customPrompt: e.target.value }))
            }
            placeholder="e.g. 'Warm golden hour lighting, softer radiant skin glow, crisp HD eye clarity'..."
            className="w-full px-4 py-3 pr-16 rounded-xl bg-[rgba(99,102,241,0.06)] border border-[rgba(99,102,241,0.18)] text-sm text-[var(--color-snow)] placeholder:text-[var(--color-ghost)]/70 focus:outline-none focus:border-[var(--color-uv-start)] focus:ring-1 focus:ring-[var(--color-uv-start)] resize-none transition-all"
          />
          {settings.customPrompt && (
            <button
              type="button"
              onClick={() => setSettings((prev) => ({ ...prev, customPrompt: '' }))}
              className="absolute top-2.5 right-2.5 text-xs px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[var(--color-mist)] transition-colors"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[var(--color-ghost)] flex items-center gap-1 mr-1">
            <Sparkles className="w-3 h-3 text-amber-400" />
            Presets:
          </span>
          {PROMPT_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                setSettings((prev) => ({ ...prev, customPrompt: preset.value }))
              }
              className="text-xs px-2.5 py-1 rounded-full bg-[rgba(99,102,241,0.1)] hover:bg-[rgba(99,102,241,0.22)] border border-[rgba(99,102,241,0.22)] text-[var(--color-mist)] hover:text-white transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Advanced: Gemini API Key & Engine Mode */}
      <div className="border-t border-[rgba(99,102,241,0.1)] pt-4">
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="flex items-center gap-2 text-sm text-[var(--color-ghost)] hover:text-[var(--color-uv-glow)] transition-colors"
        >
          {showAdvanced ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
          <Key className="w-3.5 h-3.5" />
          Advanced: Gemini Vision Quality Analyzer & Engine Mode
        </button>

        {showAdvanced && (
          <div className="mt-4 space-y-4 animate-fade-in">
            <div>
              <input
                type="password"
                placeholder="Enter your Google Gemini API key (optional, e.g. AIzaSy...)"
                value={settings.geminiApiKey}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    geminiApiKey: e.target.value,
                  }))
                }
                className="w-full px-4 py-2.5 rounded-xl bg-[rgba(99,102,241,0.06)] border border-[rgba(99,102,241,0.15)] text-sm text-[var(--color-snow)] placeholder:text-[var(--color-ghost)] focus:outline-none focus:border-[var(--color-uv-start)] focus:ring-1 focus:ring-[var(--color-uv-start)] transition-all"
              />
              <p className="text-xs text-[var(--color-ghost)] mt-1.5">
                When provided, Gemini Vision grades identity fidelity, skin tone naturalness, and lighting coherence directly from your browser.
              </p>
            </div>

            {backendHealth.available && (
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-[rgba(99,102,241,0.06)] border border-[rgba(99,102,241,0.15)]">
                <span className="text-xs font-medium text-[var(--color-mist)] flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-[var(--color-cyan-mid)]" />
                  Execution Engine:
                </span>
                {(['auto', 'browser', 'backend'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({ ...prev, enginePreference: mode }))
                    }
                    className={`text-xs px-3 py-1 rounded-full border transition-colors ${
                      settings.enginePreference === mode
                        ? 'bg-[var(--color-uv-start)] border-[var(--color-uv-mid)] text-white'
                        : 'bg-white/5 border-white/10 text-[var(--color-ghost)] hover:text-white'
                    }`}
                  >
                    {mode === 'auto'
                      ? 'Auto'
                      : mode === 'browser'
                        ? 'Browser AI (On-Device)'
                        : `FastAPI (${backendHealth.engine})`}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Execute Button */}
      <div className="pt-1 flex flex-col items-center">
        <button
          type="button"
          className="btn-primary"
          disabled={!canProcess}
          onClick={onProcess}
        >
          <span className="flex items-center gap-3">
            <Zap className="w-5 h-5" />
            Execute Antigravity Face Swap
          </span>
        </button>

        {!canProcess ? (
          <p className="text-center text-xs text-[var(--color-ghost)] mt-3">
            Upload all three photos to enable processing
          </p>
        ) : (
          <p className="text-center text-xs text-emerald-400 mt-3">
            Ready — all photos calibrated for instant AI couple face swap
          </p>
        )}
      </div>
    </div>
  )
}
