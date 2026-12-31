import { useState, useRef, useCallback, useEffect } from 'react'
import {
  Download,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Info,
  CheckCircle,
  AlertTriangle,
  Bot,
  Wand2,
  Sparkles,
  Loader2,
} from 'lucide-react'
import { blobToDataUrl } from '../engine/imageUtils'
import type { ProcessingResult } from '../types'

interface ResultPanelProps {
  result: ProcessingResult
  targetFile: File | null
  onReset: () => void
  onRefine: (prompt: string) => Promise<void>
  isRefining: boolean
}

const REFINE_QUICK_TWEAKS = [
  { label: '🌅 Warmer', prompt: 'Warm golden hour lighting, cozy amber glow' },
  { label: '✨ Soft Skin', prompt: 'Fairer radiant skin tone, soft focus texture' },
  { label: '🔍 Sharpen', prompt: 'Crisp ultra-HD details, clean sharp beard edges' },
  { label: '❄️ Cool Moody', prompt: 'Cool cinematic atmosphere, deep rich tones' },
]

/** Pixel-accurate Before/After comparison slider using CSS clip-path */
function ComparisonSlider({
  beforeSrc,
  afterSrc,
}: {
  beforeSrc: string
  afterSrc: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(50)
  const [isDragging, setIsDragging] = useState(false)

  const updatePosition = useCallback((clientX: number) => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    if (rect.width <= 0) return
    const x = clientX - rect.left
    const pct = Math.max(0, Math.min(100, (x / rect.width) * 100))
    setPosition(pct)
  }, [])

  useEffect(() => {
    const handleMove = (e: MouseEvent | TouchEvent) => {
      if (!isDragging) return
      if ('touches' in e && e.touches.length > 0) {
        e.preventDefault()
        updatePosition(e.touches[0].clientX)
      } else if ('clientX' in e) {
        updatePosition(e.clientX)
      }
    }
    const handleUp = () => setIsDragging(false)

    if (isDragging) {
      window.addEventListener('mousemove', handleMove)
      window.addEventListener('mouseup', handleUp)
      window.addEventListener('touchmove', handleMove, { passive: false })
      window.addEventListener('touchend', handleUp)
    }

    return () => {
      window.removeEventListener('mousemove', handleMove)
      window.removeEventListener('mouseup', handleUp)
      window.removeEventListener('touchmove', handleMove)
      window.removeEventListener('touchend', handleUp)
    }
  }, [isDragging, updatePosition])

  return (
    <div
      ref={containerRef}
      className="comparison-container"
      onMouseDown={(e) => {
        setIsDragging(true)
        updatePosition(e.clientX)
      }}
      onTouchStart={(e) => {
        if (e.touches[0]) {
          setIsDragging(true)
          updatePosition(e.touches[0].clientX)
        }
      }}
    >
      {/* After (full base image) */}
      <img src={afterSrc} alt="After - Swapped Couple" className="w-full block" />

      {/* Before (exact overlay clipped with CSS clip-path for zero layout distortion) */}
      <img
        src={beforeSrc}
        alt="Before - Original Target"
        className="absolute inset-0 w-full h-full object-cover"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      />

      {/* Labels */}
      <div className="absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-semibold text-white bg-black/60 backdrop-blur-sm pointer-events-none">
        Before
      </div>
      <div className="absolute top-3 right-3 px-3 py-1 rounded-full text-xs font-semibold text-white bg-[var(--color-uv-start)]/80 backdrop-blur-sm pointer-events-none">
        After
      </div>

      {/* Slider Line & Handle */}
      <div
        className="comparison-slider-line"
        style={{ left: `${position}%` }}
      >
        <div className="comparison-slider-handle">
          <div className="flex items-center gap-0.5 text-[var(--color-abyss)]">
            <ChevronLeft className="w-3 h-3" />
            <ChevronRight className="w-3 h-3" />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function ResultPanel({
  result,
  targetFile,
  onReset,
  onRefine,
  isRefining,
}: ResultPanelProps) {
  const [targetPreview, setTargetPreview] = useState<string | null>(null)
  const [refinePrompt, setRefinePrompt] = useState('')
  const [refineError, setRefineError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (!targetFile) {
      setTargetPreview(null)
      return
    }
    blobToDataUrl(targetFile)
      .then((url) => {
        if (active) setTargetPreview(url)
      })
      .catch(() => {
        if (active) setTargetPreview(null)
      })
    return () => {
      active = false
    }
  }, [targetFile])

  const handleRefineSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!refinePrompt.trim() || isRefining) return
    setRefineError(null)
    try {
      await onRefine(refinePrompt.trim())
      setRefinePrompt('')
    } catch (err) {
      setRefineError(err instanceof Error ? err.message : 'Refinement failed.')
    }
  }

  const meta = result.execution_metadata

  return (
    <div className="animate-fade-in-up space-y-6">
      {/* Success Banner */}
      <div className="glass-card p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-[var(--color-success)]/15 flex items-center justify-center flex-shrink-0">
            <CheckCircle className="w-6 h-6 text-[var(--color-success)]" />
          </div>
          <div className="min-w-0">
            <h2
              className="text-xl font-bold text-[var(--color-snow)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Face Swap Complete!
            </h2>
            <p className="text-sm text-[var(--color-ghost)] truncate">
              Job #{result.job_id} • {meta.ai_engine}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <a
            href={result.download_url}
            download={result.filename || `antigravity_result_${result.job_id}.jpg`}
            className="btn-primary !py-2.5 !px-5 !text-sm"
          >
            <span className="flex items-center gap-2">
              <Download className="w-4 h-4" />
              Download HD
            </span>
          </a>
          <button
            type="button"
            onClick={onReset}
            className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-full border border-[rgba(99,102,241,0.25)] text-[var(--color-ghost)] hover:text-[var(--color-snow)] hover:border-[rgba(99,102,241,0.5)] transition-all"
          >
            <RotateCcw className="w-4 h-4" />
            New Swap
          </button>
        </div>
      </div>

      {/* Comparison Slider */}
      <div className="glass-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3
            className="text-lg font-semibold flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span className="w-2 h-2 rounded-full bg-[var(--color-uv-start)]" />
            Before / After Comparison
          </h3>
          <span className="text-xs text-[var(--color-ghost)]">
            Drag slider horizontally to compare
          </span>
        </div>

        {targetPreview ? (
          <div className="result-glow rounded-xl">
            <ComparisonSlider
              beforeSrc={targetPreview}
              afterSrc={result.preview_url}
            />
          </div>
        ) : (
          <div className="rounded-xl overflow-hidden result-glow">
            <img
              src={result.preview_url}
              alt="Processed couple swap result"
              className="w-full"
            />
          </div>
        )}
      </div>

      {/* Iterative Prompt Refinement */}
      <div className="glass-card p-5 space-y-3 border-[rgba(99,102,241,0.3)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            className="text-base font-semibold flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Sparkles className="w-4 h-4 text-[var(--color-plasma-start)]" />
            Refine & Stylize This Result
          </h3>
          <span className="text-xs text-[var(--color-ghost)]">
            Apply warmth, soft skin, sharpening, or cinematic mood instantly
          </span>
        </div>

        <form onSubmit={handleRefineSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={refinePrompt}
            onChange={(e) => setRefinePrompt(e.target.value)}
            placeholder="e.g. 'Warm golden hour glow, softer skin texture, crisp details'..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-[rgba(99,102,241,0.08)] border border-[rgba(99,102,241,0.22)] text-sm text-[var(--color-snow)] placeholder:text-[var(--color-ghost)]/70 focus:outline-none focus:border-[var(--color-uv-start)]"
          />
          <button
            type="submit"
            disabled={!refinePrompt.trim() || isRefining}
            className="btn-primary !py-2.5 !px-5 !text-sm !rounded-xl flex-shrink-0"
          >
            <span className="flex items-center gap-2">
              {isRefining ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {isRefining ? 'Refining...' : 'Apply Changes'}
            </span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[var(--color-ghost)]">Quick tweaks:</span>
          {REFINE_QUICK_TWEAKS.map((tweak) => (
            <button
              key={tweak.label}
              type="button"
              onClick={() => setRefinePrompt(tweak.prompt)}
              className="text-xs px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/12 border border-white/10 text-[var(--color-mist)] transition-colors"
            >
              {tweak.label}
            </button>
          ))}
        </div>

        {refineError && (
          <p className="text-xs text-red-300" role="alert">
            {refineError}
          </p>
        )}
      </div>

      {/* Processing Steps & Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Steps */}
        <div className="glass-card p-5">
          <h3
            className="text-base font-semibold mb-3 flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Info className="w-4 h-4 text-[var(--color-uv-start)]" />
            Processing Pipeline
          </h3>
          <div className="space-y-1">
            {result.processing_steps.map((step, i) => (
              <div key={`${i}-${step.slice(0, 16)}`} className="step-item">
                {step.startsWith('⚠️') ? (
                  <AlertTriangle className="w-4 h-4 text-[var(--color-warning)] flex-shrink-0" />
                ) : (
                  <CheckCircle className="w-4 h-4 text-[var(--color-success)] flex-shrink-0" />
                )}
                <span>{step.replace(/^[✅⚠️✨☁️]\s*/, '')}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Metadata */}
        <div className="glass-card p-5">
          <h3
            className="text-base font-semibold mb-3 flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Bot className="w-4 h-4 text-[var(--color-cyan-start)]" />
            Execution Metadata
          </h3>
          <div className="space-y-2 text-sm">
            {[
              ['Husband File', meta.husband_file || 'Current Session'],
              ['Wife File', meta.wife_file || 'Current Session'],
              ['Target File', meta.target_file || 'Reference Scene'],
              meta.faces_detected
                ? [
                    'Faces Detected',
                    `H: ${meta.faces_detected.husband} / W: ${meta.faces_detected.wife} / T: ${meta.faces_detected.target}`,
                  ]
                : null,
              [
                'Skin Tone',
                meta.skin_tone_matched === undefined
                  ? 'Preserved'
                  : meta.skin_tone_matched
                    ? 'Applied'
                    : 'Skipped',
              ],
              [
                'Body Proportions',
                meta.body_proportions_applied === undefined
                  ? 'Preserved'
                  : meta.body_proportions_applied
                    ? 'Applied'
                    : 'Skipped',
              ],
              [
                'Lighting',
                meta.lighting_harmonized === undefined
                  ? 'Preserved'
                  : meta.lighting_harmonized
                    ? 'Applied'
                    : 'Skipped',
              ],
              meta.custom_prompt ? ['Prompt', `"${meta.custom_prompt}"`] : null,
            ]
              .filter((entry): entry is [string, string] => Boolean(entry))
              .map(([label, value]) => (
                <div key={label} className="flex justify-between items-center gap-4">
                  <span className="text-[var(--color-ghost)] flex-shrink-0">{label}</span>
                  <span className="text-[var(--color-snow)] font-medium truncate text-right">
                    {value}
                  </span>
                </div>
              ))}
          </div>
        </div>
      </div>

      {/* Gemini Analysis */}
      {result.gemini_analysis && (
        <div className="glass-card p-5 animate-fade-in-up">
          <h3
            className="text-base font-semibold mb-3 flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span className="text-lg">✨</span>
            Gemini Vision Quality Analysis
          </h3>
          <p className="text-sm text-[var(--color-mist)] leading-relaxed whitespace-pre-wrap">
            {result.gemini_analysis}
          </p>
        </div>
      )}
    </div>
  )
}
