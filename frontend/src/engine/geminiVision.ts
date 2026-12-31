/**
 * Optional Gemini Vision multimodal quality evaluator using the official REST API.
 * Runs cleanly from Netlify/browser when the user provides their own API key.
 */

function stripDataUrlPrefix(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl)
  if (match) {
    return { mimeType: match[1], data: match[2] }
  }
  return { mimeType: 'image/jpeg', data: dataUrl }
}

export async function evaluateSwapWithGemini(params: {
  apiKey: string
  resultDataUrl: string
  targetDataUrl?: string
  customPrompt?: string
}): Promise<{ analysis: string | null; warning?: string }> {
  const key = params.apiKey.trim()
  if (!key) return { analysis: null }

  const models = ['gemini-2.5-flash', 'gemini-2.0-flash']
  const resultImg = stripDataUrlPrefix(params.resultDataUrl)
  const promptNote = params.customPrompt?.trim()
    ? ` The user also requested these styles/changes: "${params.customPrompt.trim()}".`
    : ''

  const parts: Array<Record<string, unknown>> = [
    {
      text: params.targetDataUrl
        ? `Evaluate this couple face swap result compared to the target reference photo.${promptNote} Grade on a scale of 1-10: 1) Face identity & alignment, 2) Skin tone naturalness, 3) Shadow/lighting coherence. Provide 2 concise bullet points of constructive appraisal.`
        : `Analyze this couple photo after applying the user prompt: "${params.customPrompt || ''}". Assess if the visual adjustments look natural, balanced, and aesthetic in 2 concise bullet points.`,
    },
    {
      inline_data: {
        mime_type: resultImg.mimeType,
        data: resultImg.data,
      },
    },
  ]

  if (params.targetDataUrl) {
    const refImg = stripDataUrlPrefix(params.targetDataUrl)
    parts.push({ text: 'Reference Target:' })
    parts.push({
      inline_data: {
        mime_type: refImg.mimeType,
        data: refImg.data,
      },
    })
  }

  let lastError = 'Gemini API request failed'
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
        }),
      })

      const body = await resp.json().catch(() => null)
      if (!resp.ok) {
        const apiMsg =
          body && typeof body === 'object' && 'error' in body
            ? String((body as { error?: { message?: string } }).error?.message || `HTTP ${resp.status}`)
            : `HTTP ${resp.status}`
        lastError = apiMsg
        continue
      }

      const text = (body as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      })?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim()

      if (text) {
        return { analysis: text }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error'
    }
  }

  return { analysis: null, warning: lastError }
}
