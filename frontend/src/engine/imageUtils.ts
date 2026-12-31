/**
 * Image loading, EXIF normalization, compression, and safe network helpers.
 */

export interface LoadedCanvasImage {
  canvas: HTMLCanvasElement
  width: number
  height: number
}

export interface OptimizedUpload {
  file: File
  previewUrl: string
  width: number
  height: number
  size: number
}

/**
 * Loads a File, Blob, or URL into an HTMLCanvasElement, applying EXIF orientation
 * and clamping the longest edge to `maxDim` for fast, memory-safe processing.
 */
export async function loadNormalizedImage(
  input: File | Blob | string,
  maxDim = 1280
): Promise<LoadedCanvasImage> {
  // Prefer createImageBitmap with EXIF orientation when given a Blob/File
  if (typeof input !== 'string' && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(input, {
        imageOrientation: 'from-image',
      })
      const { width, height } = computeScaledDimensions(bitmap.width, bitmap.height, maxDim)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) {
        bitmap.close()
        throw new Error('Could not initialize 2D canvas context.')
      }
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, width, height)
      bitmap.close()
      return { canvas, width, height }
    } catch {
      // Fall back to HTMLImageElement decoding below
    }
  }

  const srcUrl =
    typeof input === 'string' ? input : await blobToDataUrl(input)

  const img = await loadHtmlImage(srcUrl)
  const naturalW = img.naturalWidth || img.width
  const naturalH = img.naturalHeight || img.height
  if (!naturalW || !naturalH) {
    throw new Error('Selected image has invalid dimensions and could not be decoded.')
  }

  const { width, height } = computeScaledDimensions(naturalW, naturalH, maxDim)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.')
  }
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, width, height)
  return { canvas, width, height }
}

export function computeScaledDimensions(
  w: number,
  h: number,
  maxDim: number
): { width: number; height: number } {
  if (w <= maxDim && h <= maxDim) {
    return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }
  }
  const scale = maxDim / Math.max(w, h)
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('Could not read the selected image file.'))
      }
    }
    reader.onerror = () => reject(new Error('Could not read the selected image. Please try another file.'))
    reader.onabort = () => reject(new Error('Reading the image was interrupted. Please try again.'))
    reader.readAsDataURL(blob)
  })
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to decode image. Please select a JPG, PNG, or WebP photo.'))
    img.src = src
  })
}

/**
 * Optimizes large mobile camera photos into a normalized JPEG file and crisp preview URL.
 */
export async function optimizeUploadedImage(
  rawFile: File,
  maxDim = 1400,
  quality = 0.92
): Promise<OptimizedUpload> {
  const { canvas, width, height } = await loadNormalizedImage(rawFile, maxDim)
  const previewUrl = canvas.toDataURL('image/jpeg', quality)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
  )

  if (!blob) {
    return {
      file: rawFile,
      previewUrl,
      width,
      height,
      size: rawFile.size,
    }
  }

  const baseName = (rawFile.name || 'photo').replace(/\.[^/.]+$/, '') || 'photo'
  const normalizedFile = new File([blob], `${baseName}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  })

  return {
    file: normalizedFile,
    previewUrl,
    width,
    height,
    size: normalizedFile.size,
  }
}

export function isSupportedImageFile(file: File): boolean {
  const hasImageMime = Boolean(file.type && file.type.startsWith('image/'))
  const hasImageExt = /\.(avif|bmp|gif|heic|heif|jfif|jpe?g|png|tiff?|webp)$/i.test(file.name || '')
  return hasImageMime || hasImageExt
}

export function generateJobId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8)
  }
  return Math.random().toString(16).slice(2, 10)
}

/**
 * Safely parses JSON from fetch responses, returning descriptive errors for HTML/empty responses.
 */
export async function safeFetchJson<T = Record<string, unknown>>(
  url: string,
  options?: RequestInit
): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, options)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network failure'
    throw new Error(`Network request failed: ${msg}`)
  }

  const contentType = response.headers.get('content-type') || ''
  const rawText = await response.text()

  let parsed: unknown = null
  if (rawText.trim().length > 0 && (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('['))) {
    try {
      parsed = JSON.parse(rawText)
    } catch {
      parsed = null
    }
  }

  if (!response.ok) {
    const detail =
      parsed && typeof parsed === 'object' && 'detail' in parsed
        ? String((parsed as { detail: unknown }).detail)
        : rawText.trim().length > 0 && !rawText.includes('<!DOCTYPE') && !rawText.includes('<html') && rawText.length < 300
          ? rawText.trim()
          : `Request failed with HTTP ${response.status}`
    throw new Error(detail)
  }

  if (parsed === null) {
    throw new Error('Server returned a non-JSON response.')
  }

  return parsed as T
}
