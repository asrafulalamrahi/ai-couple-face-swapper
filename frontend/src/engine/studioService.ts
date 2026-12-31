/**
 * Unified Studio Service
 *
 * Automatically works 100% client-side on Netlify (zero errors, zero backend required),
 * while seamlessly supporting a live FastAPI backend if configured via VITE_API_BASE_URL
 * or running locally behind Vite's dev proxy.
 */

import {
  executeBrowserCoupleSwap,
  refineBrowserSwapResult,
} from './faceSwapEngine'
import {
  deleteLocalGalleryItem,
  listLocalGallery,
  saveLocalGalleryItem,
} from './galleryStore'
import { safeFetchJson } from './imageUtils'
import type {
  BackendHealth,
  GalleryItem,
  ProcessingResult,
  SwapSettings,
  UploadState,
} from '../types'

function getConfiguredApiBase(): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || ''
  return envBase.replace(/\/+$/, '')
}

function resolveApiUrl(path: string, baseUrl: string): string {
  if (/^https?:\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return path
  }
  return baseUrl ? `${baseUrl}${path}` : path
}

/**
 * Quietly checks whether a Python FastAPI backend is reachable.
 * On Netlify (static hosting with no VITE_API_BASE_URL), skips probing `/api/health`
 * in production so the browser console stays 100% clean with zero 404 network errors.
 */
export async function probeBackendHealth(): Promise<BackendHealth> {
  const configuredBase = getConfiguredApiBase()

  // Only probe a remote Python backend when VITE_API_BASE_URL is explicitly configured.
  // Keeps Netlify and local static previews 100% free of 404/502 console noise.
  if (!configuredBase) {
    return {
      available: false,
      baseUrl: '',
      engine: 'Browser AI Engine',
      storage: 'Local Studio Storage',
      googleDriveConnected: false,
    }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3500)

  try {
    const data = await safeFetchJson<{
      status?: string
      engine?: string
      storage?: string
      google_drive_connected?: boolean
    }>(resolveApiUrl('/api/health', configuredBase), {
      method: 'GET',
      signal: controller.signal,
    })

    if (data && data.status === 'healthy') {
      return {
        available: true,
        baseUrl: configuredBase,
        engine: data.engine || 'FastAPI Backend',
        storage: data.storage || 'Server Storage',
        googleDriveConnected: Boolean(data.google_drive_connected),
      }
    }
  } catch {
    // Backend unavailable — smoothly run in Browser AI mode
  } finally {
    clearTimeout(timeout)
  }

  return {
    available: false,
    baseUrl: configuredBase,
    engine: 'Browser AI Engine',
    storage: 'Local Studio Storage',
    googleDriveConnected: false,
  }
}

export async function executeStudioCoupleSwap(
  uploads: UploadState,
  settings: SwapSettings,
  backendHealth: BackendHealth,
  onProgress?: (pct: number, stepLabel: string) => void
): Promise<ProcessingResult> {
  const useBackend =
    backendHealth.available &&
    (settings.enginePreference === 'backend' ||
      (settings.enginePreference === 'auto' && Boolean(backendHealth.baseUrl)))

  if (useBackend && uploads.husband && uploads.wife && uploads.target) {
    try {
      onProgress?.(20, 'Uploading photos to FastAPI AI server...')
      const formData = new FormData()
      if (settings.invertMapping) {
        formData.append('husband_face', uploads.wife)
        formData.append('wife_face', uploads.husband)
      } else {
        formData.append('husband_face', uploads.husband)
        formData.append('wife_face', uploads.wife)
      }
      formData.append('target_couple', uploads.target)
      formData.append('skin_tone_matching', String(settings.skinToneMatching))
      formData.append('body_proportion_matching', String(settings.bodyProportionMatching))
      formData.append('lighting_harmonization', String(settings.lightingHarmonization))
      if (settings.customPrompt.trim()) {
        formData.append('custom_prompt', settings.customPrompt.trim())
      }
      if (settings.geminiApiKey.trim()) {
        formData.append('gemini_api_key', settings.geminiApiKey.trim())
      }

      onProgress?.(55, 'Running server-side face swap pipeline...')
      const raw = await safeFetchJson<Omit<ProcessingResult, 'filename' | 'engine_mode'>>(
        resolveApiUrl('/api/antigravity/execute-couple-swap', backendHealth.baseUrl),
        { method: 'POST', body: formData }
      )

      onProgress?.(100, 'Complete!')
      const filename = `antigravity_result_${raw.job_id}.jpg`
      return {
        ...raw,
        filename,
        engine_mode: 'backend',
        preview_url: resolveApiUrl(raw.preview_url, backendHealth.baseUrl),
        download_url: resolveApiUrl(raw.download_url, backendHealth.baseUrl),
      }
    } catch (err) {
      // If user explicitly picked backend, surface the error; otherwise fall back to browser AI seamlessly
      if (settings.enginePreference === 'backend') {
        throw err
      }
    }
  }

  // Primary Netlify-native path: 100% browser-side AI face swap
  const result = await executeBrowserCoupleSwap(uploads, settings, onProgress)

  await saveLocalGalleryItem({
    id: result.job_id,
    job_id: result.job_id,
    filename: result.filename,
    preview_url: result.preview_url,
    download_url: result.download_url,
    created_at: new Date().toISOString(),
    ai_engine: result.execution_metadata.ai_engine,
    custom_prompt: result.execution_metadata.custom_prompt,
    source: 'local',
  })

  return result
}

export async function refineStudioResult(
  previousResult: ProcessingResult,
  prompt: string,
  geminiApiKey: string,
  backendHealth: BackendHealth
): Promise<ProcessingResult> {
  if (previousResult.engine_mode === 'backend' && backendHealth.available) {
    try {
      const formData = new FormData()
      formData.append('job_id', previousResult.job_id)
      formData.append('custom_prompt', prompt.trim())
      if (geminiApiKey.trim()) {
        formData.append('gemini_api_key', geminiApiKey.trim())
      }
      const raw = await safeFetchJson<Omit<ProcessingResult, 'filename' | 'engine_mode'>>(
        resolveApiUrl('/api/antigravity/refine-swap', backendHealth.baseUrl),
        { method: 'POST', body: formData }
      )
      return {
        ...raw,
        filename: `antigravity_result_${raw.job_id}.jpg`,
        engine_mode: 'backend',
        preview_url: resolveApiUrl(raw.preview_url, backendHealth.baseUrl),
        download_url: resolveApiUrl(raw.download_url, backendHealth.baseUrl),
      }
    } catch {
      // Fall back to in-browser refinement seamlessly
    }
  }

  const refined = await refineBrowserSwapResult(previousResult, prompt, geminiApiKey)
  await saveLocalGalleryItem({
    id: refined.job_id,
    job_id: refined.job_id,
    filename: refined.filename,
    preview_url: refined.preview_url,
    download_url: refined.download_url,
    created_at: new Date().toISOString(),
    ai_engine: refined.execution_metadata.ai_engine,
    custom_prompt: refined.execution_metadata.custom_prompt,
    source: 'local',
  })
  return refined
}

export async function loadStudioGallery(backendHealth: BackendHealth): Promise<GalleryItem[]> {
  const localItems = await listLocalGallery()

  if (!backendHealth.available) {
    return localItems
  }

  try {
    const data = await safeFetchJson<{
      outputs?: Array<{
        filename: string
        preview_url: string
        download_url: string
        created_at?: string
      }>
    }>(resolveApiUrl('/api/antigravity/gallery', backendHealth.baseUrl))

    const remoteItems: GalleryItem[] = (data.outputs || []).map((item) => ({
      id: `remote_${item.filename}`,
      job_id: item.filename.replace(/^antigravity_result_|\.jpg$/g, ''),
      filename: item.filename,
      preview_url: resolveApiUrl(item.preview_url, backendHealth.baseUrl),
      download_url: resolveApiUrl(item.download_url, backendHealth.baseUrl),
      created_at: item.created_at || new Date().toISOString(),
      ai_engine: backendHealth.engine,
      source: 'backend',
    }))

    const seen = new Set(localItems.map((i) => i.filename))
    return [...localItems, ...remoteItems.filter((i) => !seen.has(i.filename))]
  } catch {
    return localItems
  }
}

export async function deleteStudioGalleryItem(
  item: GalleryItem,
  backendHealth: BackendHealth
): Promise<void> {
  if (item.source === 'backend' && backendHealth.available) {
    await safeFetchJson(
      resolveApiUrl(`/api/antigravity/delete/${encodeURIComponent(item.filename)}`, backendHealth.baseUrl),
      { method: 'DELETE' }
    )
    return
  }
  await deleteLocalGalleryItem(item.id)
}
