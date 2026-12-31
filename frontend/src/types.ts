export interface UploadState {
  husband: File | null
  wife: File | null
  target: File | null
}

export interface SwapSettings {
  skinToneMatching: boolean
  bodyProportionMatching: boolean
  lightingHarmonization: boolean
  invertMapping: boolean
  customPrompt: string
  geminiApiKey: string
  enginePreference: 'auto' | 'browser' | 'backend'
}

export interface ExecutionMetadata {
  husband_file?: string
  wife_file?: string
  target_file?: string
  parent_job_id?: string
  custom_prompt?: string | null
  prompt_modifications?: string[]
  cloud_storage?: string
  faces_detected?: {
    husband: number
    wife: number
    target: number
  }
  skin_tone_matched?: boolean
  body_proportions_applied?: boolean
  lighting_harmonized?: boolean
  mapping_inverted?: boolean
  ai_engine: string
}

export interface ProcessingResult {
  status: string
  job_id: string
  filename: string
  message: string
  download_url: string
  preview_url: string
  processing_steps: string[]
  gemini_analysis: string | null
  execution_metadata: ExecutionMetadata
  engine_mode: 'browser' | 'backend'
}

export interface GalleryItem {
  id: string
  job_id: string
  filename: string
  preview_url: string
  download_url: string
  created_at: string
  ai_engine: string
  custom_prompt?: string | null
  source: 'local' | 'backend'
}

export interface BackendHealth {
  available: boolean
  baseUrl: string
  engine: string
  storage: string
  googleDriveConnected: boolean
}
