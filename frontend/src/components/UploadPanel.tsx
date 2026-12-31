import { useRef, useState, useCallback, useEffect } from 'react'
import { Upload, User, Heart, Image, X, Check, Camera, Loader2 } from 'lucide-react'
import { isSupportedImageFile, optimizeUploadedImage } from '../engine/imageUtils'
import type { UploadState } from '../types'

interface UploadPanelProps {
  uploads: UploadState
  setUploads: React.Dispatch<React.SetStateAction<UploadState>>
}

interface DropzoneConfig {
  key: keyof UploadState
  label: string
  sublabel: string
  captureMode: 'user' | 'environment'
  icon: React.ReactNode
  accentFrom: string
  accentTo: string
}

const dropzones: DropzoneConfig[] = [
  {
    key: 'husband',
    label: "Husband's Face",
    sublabel: 'Source face photo — mapped to the male subject',
    captureMode: 'user',
    icon: <User className="w-8 h-8" />,
    accentFrom: '#6366f1',
    accentTo: '#8b5cf6',
  },
  {
    key: 'wife',
    label: "Wife's Face",
    sublabel: 'Source face photo — mapped to the female subject',
    captureMode: 'user',
    icon: <Heart className="w-8 h-8" />,
    accentFrom: '#ec4899',
    accentTo: '#f43f5e',
  },
  {
    key: 'target',
    label: 'Target Couple',
    sublabel: 'Reference photo — pose, clothes & scene preserved',
    captureMode: 'environment',
    icon: <Image className="w-8 h-8" />,
    accentFrom: '#06b6d4',
    accentTo: '#22d3ee',
  },
]

function DropzoneCard({
  config,
  file,
  onFile,
  onClear,
}: {
  config: DropzoneConfig
  file: File | null
  onFile: (f: File) => void
  onClear: () => void
}) {
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const readId = useRef(0)
  const [dragActive, setDragActive] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [optimizing, setOptimizing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Clear local preview whenever parent resets upload state
  useEffect(() => {
    if (!file) {
      setPreview(null)
      setError(null)
    }
  }, [file])

  const handleFile = useCallback(
    async (selectedFile: File) => {
      if (!isSupportedImageFile(selectedFile)) {
        setError('Please choose an image file (JPG, PNG, WebP, or AVIF).')
        return
      }

      const currentRead = ++readId.current
      setError(null)
      setOptimizing(true)

      try {
        const optimized = await optimizeUploadedImage(selectedFile, 1400, 0.92)
        if (currentRead !== readId.current) return
        setPreview(optimized.previewUrl)
        onFile(optimized.file)
      } catch (readError) {
        if (currentRead !== readId.current) return
        setError(
          readError instanceof Error
            ? readError.message
            : 'Could not read this image. Please try another file.'
        )
      } finally {
        if (currentRead === readId.current) {
          setOptimizing(false)
        }
      }
    },
    [onFile]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setDragActive(false)
      const droppedFile = e.dataTransfer.files[0]
      if (droppedFile) void handleFile(droppedFile)
    },
    [handleFile]
  )

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFile = e.currentTarget.files?.[0]
      e.currentTarget.value = ''
      if (selectedFile) void handleFile(selectedFile)
    },
    [handleFile]
  )

  const handleClear = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation()
      readId.current += 1
      onClear()
      setPreview(null)
      setError(null)
      setOptimizing(false)
      if (galleryInputRef.current) galleryInputRef.current.value = ''
      if (cameraInputRef.current) cameraInputRef.current.value = ''
    },
    [onClear]
  )

  const openGallery = (e: React.MouseEvent) => {
    e.stopPropagation()
    galleryInputRef.current?.click()
  }

  const openCamera = (e: React.MouseEvent) => {
    e.stopPropagation()
    cameraInputRef.current?.click()
  }

  return (
    <div
      className={`dropzone relative flex flex-col justify-center ${dragActive ? 'active' : ''} ${file ? 'has-file' : ''}`}
      onClick={() => {
        if (!file && !optimizing) galleryInputRef.current?.click()
      }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          galleryInputRef.current?.click()
        }
      }}
      role="button"
      tabIndex={0}
      aria-label={`Choose ${config.label} image`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragActive(true)
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      style={{ minHeight: '280px' }}
    >
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={`Select ${config.label} from gallery`}
        onChange={handleChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture={config.captureMode}
        className="hidden"
        aria-label={`Capture ${config.label} with camera`}
        onChange={handleChange}
      />

      {optimizing ? (
        <div className="flex flex-col items-center justify-center gap-3 py-8 relative z-10">
          <Loader2 className="w-9 h-9 text-[var(--color-uv-glow)] animate-spin" />
          <p className="text-xs font-medium text-[var(--color-mist)]">
            Optimizing & calibrating photo...
          </p>
        </div>
      ) : preview && file ? (
        <div className="relative w-full h-full min-h-[230px]">
          <img
            src={preview}
            alt={config.label}
            className="preview-image absolute inset-0 w-full h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/45 rounded-[calc(var(--radius-xl)-4px)] flex flex-col justify-between p-3.5">
            <div className="flex items-center justify-between">
              <div
                className="px-3 py-1 rounded-full text-xs font-semibold text-white backdrop-blur-md flex items-center gap-1.5"
                style={{
                  background: `linear-gradient(135deg, ${config.accentFrom}cc, ${config.accentTo}cc)`,
                }}
              >
                <Check className="w-3.5 h-3.5" />
                {config.label}
              </div>
              <button
                type="button"
                onClick={handleClear}
                className="w-7 h-7 rounded-full bg-black/60 hover:bg-red-500/80 flex items-center justify-center transition-colors backdrop-blur-sm border border-white/15"
                title="Remove photo"
                aria-label={`Remove ${config.label} image`}
              >
                <X className="w-3.5 h-3.5 text-white" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-white/85 bg-black/50 backdrop-blur-sm px-2.5 py-1 rounded-lg">
                <span className="truncate max-w-[140px]">{file.name}</span>
                <span className="text-white/60 font-mono text-[11px]">
                  {(file.size / 1024).toFixed(0)} KB
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openGallery}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-sm text-xs font-medium text-white flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Image className="w-3.5 h-3.5" />
                  Replace
                </button>
                <button
                  type="button"
                  onClick={openCamera}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-indigo-500/60 hover:bg-indigo-500/80 backdrop-blur-sm text-xs font-medium text-white flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Retake
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4 py-4 relative z-10">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center"
            style={{
              background: `linear-gradient(135deg, ${config.accentFrom}25, ${config.accentTo}25)`,
              color: config.accentFrom,
            }}
          >
            {config.icon}
          </div>
          <div>
            <p
              className="text-base font-semibold text-[var(--color-snow)]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {config.label}
            </p>
            <p className="text-xs text-[var(--color-ghost)] mt-1 max-w-[210px] mx-auto">
              {config.sublabel}
            </p>
          </div>
          <div className="flex items-center gap-2 w-full max-w-[230px]">
            <button
              type="button"
              onClick={openGallery}
              className="flex-1 py-2 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Gallery
            </button>
            <button
              type="button"
              onClick={openCamera}
              className="flex-1 py-2 px-3 rounded-xl bg-[rgba(99,102,241,0.2)] hover:bg-[rgba(99,102,241,0.35)] border border-[rgba(99,102,241,0.35)] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-3.5 h-3.5" />
              Camera
            </button>
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <span className="text-[11px] text-[var(--color-ghost)] opacity-75">
              or drag & drop a photo here
            </span>
            {error && (
              <p className="max-w-[240px] text-center text-xs text-red-300" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function UploadPanel({ uploads, setUploads }: UploadPanelProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
      {dropzones.map((config) => (
        <div key={config.key} className="animate-fade-in-up">
          <DropzoneCard
            config={config}
            file={uploads[config.key]}
            onFile={(f) =>
              setUploads((prev) => ({ ...prev, [config.key]: f }))
            }
            onClear={() =>
              setUploads((prev) => ({ ...prev, [config.key]: null }))
            }
          />
        </div>
      ))}
    </div>
  )
}
