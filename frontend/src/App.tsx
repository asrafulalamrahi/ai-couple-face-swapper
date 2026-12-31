import { useState, useCallback, useEffect } from 'react'
import { ArrowLeftRight, ShieldCheck, Smartphone } from 'lucide-react'
import Header from './components/Header'
import UploadPanel from './components/UploadPanel'
import ControlPanel from './components/ControlPanel'
import ResultPanel from './components/ResultPanel'
import ProcessingOverlay from './components/ProcessingOverlay'
import GalleryPanel from './components/GalleryPanel'
import Footer from './components/Footer'
import {
  deleteStudioGalleryItem,
  executeStudioCoupleSwap,
  loadStudioGallery,
  probeBackendHealth,
  refineStudioResult,
} from './engine/studioService'
import type {
  BackendHealth,
  GalleryItem,
  ProcessingResult,
  SwapSettings,
  UploadState,
} from './types'

export type { UploadState, SwapSettings, ProcessingResult }

type AppPhase = 'upload' | 'processing' | 'result'

export default function App() {
  const [uploads, setUploads] = useState<UploadState>({
    husband: null,
    wife: null,
    target: null,
  })
  const [settings, setSettings] = useState<SwapSettings>({
    skinToneMatching: true,
    bodyProportionMatching: true,
    lightingHarmonization: true,
    invertMapping: false,
    customPrompt: '',
    geminiApiKey: '',
    enginePreference: 'auto',
  })
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({
    available: false,
    baseUrl: '',
    engine: 'Browser AI Engine',
    storage: 'Local Studio Storage',
    googleDriveConnected: false,
  })
  const [phase, setPhase] = useState<AppPhase>('upload')
  const [result, setResult] = useState<ProcessingResult | null>(null)
  const [gallery, setGallery] = useState<GalleryItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [statusLabel, setStatusLabel] = useState('Initializing AI pipeline...')
  const [isRefining, setIsRefining] = useState(false)

  const canProcess = Boolean(uploads.husband && uploads.wife && uploads.target)

  const refreshGallery = useCallback(async (health: BackendHealth) => {
    try {
      const items = await loadStudioGallery(health)
      setGallery(items)
    } catch {
      // Keep existing gallery cleanly
    }
  }, [])

  useEffect(() => {
    let active = true
    probeBackendHealth().then((health) => {
      if (!active) return
      setBackendHealth(health)
      void refreshGallery(health)
    })
    return () => {
      active = false
    }
  }, [refreshGallery])

  const handleProcess = useCallback(async () => {
    if (!canProcess) return
    setPhase('processing')
    setError(null)
    setProgress(8)
    setStatusLabel('Preparing source & couple images...')

    try {
      const data = await executeStudioCoupleSwap(
        uploads,
        settings,
        backendHealth,
        (pct, label) => {
          setProgress(pct)
          setStatusLabel(label)
        }
      )

      setProgress(100)
      setStatusLabel('Swap complete!')
      setResult(data)
      setPhase('result')
      void refreshGallery(backendHealth)
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred'
      setError(message)
      setPhase('upload')
    }
  }, [canProcess, uploads, settings, backendHealth, refreshGallery])

  const handleRefine = useCallback(
    async (prompt: string) => {
      if (!result) return
      setIsRefining(true)
      try {
        const refined = await refineStudioResult(
          result,
          prompt,
          settings.geminiApiKey,
          backendHealth
        )
        setResult(refined)
        void refreshGallery(backendHealth)
      } finally {
        setIsRefining(false)
      }
    },
    [result, settings.geminiApiKey, backendHealth, refreshGallery]
  )

  const handleReset = useCallback(() => {
    setUploads({ husband: null, wife: null, target: null })
    setResult(null)
    setPhase('upload')
    setProgress(0)
    setError(null)
  }, [])

  const handleSelectGalleryItem = useCallback((item: GalleryItem) => {
    setResult({
      status: 'success',
      job_id: item.job_id,
      filename: item.filename,
      message: 'Loaded from Studio Gallery',
      download_url: item.download_url,
      preview_url: item.preview_url,
      processing_steps: ['✅ Loaded saved output from Studio Gallery'],
      gemini_analysis: null,
      engine_mode: item.source === 'backend' ? 'backend' : 'browser',
      execution_metadata: {
        ai_engine: item.ai_engine || 'Antigravity AI Studio',
        custom_prompt: item.custom_prompt || null,
      },
    })
    setPhase('result')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleDeleteGalleryItem = useCallback(
    async (item: GalleryItem) => {
      try {
        await deleteStudioGalleryItem(item, backendHealth)
        setGallery((prev) => prev.filter((g) => g.id !== item.id))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete gallery item.')
      }
    },
    [backendHealth]
  )

  return (
    <>
      <div className="bg-mesh" />

      <div className="min-h-screen flex flex-col">
        <Header backendHealth={backendHealth} />

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {phase === 'upload' && (
            <div className="animate-fade-in-up">
              {/* Hero Header */}
              <div className="text-center max-w-3xl mx-auto mb-8 space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[rgba(99,102,241,0.12)] border border-[rgba(99,102,241,0.25)] text-xs text-[var(--color-uv-glow)] font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Zero-Server Private AI • Instant Couple Face Mapping
                </div>
                <h2
                  className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Precision Couple Face Swap{' '}
                  <span className="bg-gradient-to-r from-[var(--color-uv-start)] via-[var(--color-uv-glow)] to-[var(--color-plasma-start)] bg-clip-text text-transparent">
                    & Skin Harmonization
                  </span>
                </h2>
                <p className="text-sm text-[var(--color-ghost)] leading-relaxed">
                  Upload husband and wife portraits alongside any couple scene. Powered by 478-point facial landmark alignment, CIELAB skin tone matching, and prompt-guided stylization.
                </p>
              </div>

              {/* Error Banner */}
              {error && (
                <div
                  className="mb-6 p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 flex items-center gap-3"
                  role="alert"
                >
                  <span className="text-xl">⚠️</span>
                  <div>
                    <p className="font-semibold">Processing Error</p>
                    <p className="text-sm opacity-85">{error}</p>
                  </div>
                </div>
              )}

              {/* Upload Section */}
              <section className="mb-8">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3
                      className="text-xl font-bold"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      1. Upload Your Photos
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      <Smartphone className="w-3 h-3" />
                      Phone & Camera Ready
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        invertMapping: !prev.invertMapping,
                      }))
                    }
                    className={`text-xs px-3 py-1.5 rounded-lg border flex items-center gap-1.5 transition-colors ${
                      settings.invertMapping
                        ? 'bg-[var(--color-uv-start)]/35 border-[var(--color-uv-glow)] text-white'
                        : 'bg-[rgba(99,102,241,0.1)] border-[rgba(99,102,241,0.28)] text-indigo-300 hover:bg-[rgba(99,102,241,0.2)]'
                    }`}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    <span>
                      {settings.invertMapping
                        ? 'Inverted: Wife (Left) / Husband (Right)'
                        : 'Invert Husband / Wife Positions'}
                    </span>
                  </button>
                </div>

                <UploadPanel uploads={uploads} setUploads={setUploads} />
              </section>

              {/* Controls & Execute */}
              <section>
                <ControlPanel
                  settings={settings}
                  setSettings={setSettings}
                  backendHealth={backendHealth}
                  canProcess={canProcess}
                  onProcess={handleProcess}
                />
              </section>
            </div>
          )}

          {phase === 'processing' && (
            <ProcessingOverlay progress={progress} statusLabel={statusLabel} />
          )}

          {phase === 'result' && result && (
            <ResultPanel
              result={result}
              targetFile={uploads.target}
              onReset={handleReset}
              onRefine={handleRefine}
              isRefining={isRefining}
            />
          )}

          {/* Persistent Studio Gallery */}
          {phase !== 'processing' && (
            <GalleryPanel
              items={gallery}
              onSelect={handleSelectGalleryItem}
              onDelete={handleDeleteGalleryItem}
            />
          )}
        </main>

        <Footer />
      </div>
    </>
  )
}
