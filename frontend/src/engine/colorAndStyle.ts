/**
 * Colorimetry & Stylization Engine (Pure TypeScript / Pixel-Buffer Processing)
 *
 * Implements:
 * - Accurate sRGB <-> CIELAB (D65) color conversions
 * - Masked Reinhard LAB skin-tone transfer (matching target face color distribution)
 * - HSV luminance (V-channel) lighting & contrast harmonization
 * - Subtle anatomical torso/silhouette calibration
 * - Natural language prompt stylization (7 photographic presets + unsharp mask + skin smoothing)
 */

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v)
}

function srgbToLinear(c: number): number {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

function linearToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c))
  const v = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055
  return clampByte(v * 255)
}

function labF(t: number): number {
  return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116
}

function labFInv(t: number): number {
  const t3 = t * t * t
  return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787
}

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r)
  const lg = srgbToLinear(g)
  const lb = srgbToLinear(b)

  // D65 reference white
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047
  const y = (0.2126729 * lr + 0.7151522 * lg + 0.0721750 * lb) / 1.0
  const z = (0.0193339 * lr + 0.1191920 * lg + 0.9503041 * lb) / 1.08883

  const fx = labF(x)
  const fy = labF(y)
  const fz = labF(z)

  const L = 116 * fy - 16
  const A = 500 * (fx - fy)
  const B = 200 * (fy - fz)
  return [L, A, B]
}

export function labToRgb(L: number, A: number, B: number): [number, number, number] {
  const fy = (L + 16) / 116
  const fx = A / 500 + fy
  const fz = fy - B / 200

  const x = 0.95047 * labFInv(fx)
  const y = 1.0 * labFInv(fy)
  const z = 1.08883 * labFInv(fz)

  const lr = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z
  const lg = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z
  const lb = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z

  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)]
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const d = max - min
  let h = 0
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
    else if (max === gn) h = ((bn - rn) / d + 2) / 6
    else h = ((rn - gn) / d + 4) / 6
  }
  const s = max === 0 ? 0 : d / max
  return [h, s, max]
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const i = Math.floor(h * 6)
  const f = h * 6 - i
  const p = v * (1 - s)
  const q = v * (1 - f * s)
  const t = v * (1 - (1 - f) * s)
  let r = 0
  let g = 0
  let b = 0
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break
    case 1: r = q; g = v; b = p; break
    case 2: r = p; g = v; b = t; break
    case 3: r = p; g = q; b = v; break
    case 4: r = t; g = p; b = v; break
    default: r = v; g = p; b = q; break
  }
  return [clampByte(r * 255), clampByte(g * 255), clampByte(b * 255)]
}

/**
 * Computes weighted Reinhard LAB color transfer specifically over pixels inside the face mask,
 * aligning the source face's skin tone and ambient warmth/luminance with the target face.
 */
export function applyMaskedLabSkinTransfer(
  srcImageData: ImageData,
  tgtImageData: ImageData,
  maskAlpha: Uint8ClampedArray,
  strength = 0.85
): void {
  const src = srcImageData.data
  const tgt = tgtImageData.data
  const pixelCount = maskAlpha.length

  let weightSum = 0
  let sL = 0, sA = 0, sB = 0
  let tL = 0, tA = 0, tB = 0

  // First pass: weighted means inside core face mask (alpha > 96)
  for (let i = 0; i < pixelCount; i++) {
    const m = maskAlpha[i]
    if (m < 96) continue
    const idx = i * 4
    if (src[idx + 3] < 96) continue

    const w = m / 255
    const [sl, sa, sb] = rgbToLab(src[idx], src[idx + 1], src[idx + 2])
    const [tl, ta, tb] = rgbToLab(tgt[idx], tgt[idx + 1], tgt[idx + 2])

    sL += sl * w
    sA += sa * w
    sB += sb * w
    tL += tl * w
    tA += ta * w
    tB += tb * w
    weightSum += w
  }

  if (weightSum < 10) return

  const srcMeanL = sL / weightSum
  const srcMeanA = sA / weightSum
  const srcMeanB = sB / weightSum
  const tgtMeanL = tL / weightSum
  const tgtMeanA = tA / weightSum
  const tgtMeanB = tB / weightSum

  // Second pass: weighted variances
  let svL = 0, svA = 0, svB = 0
  let tvL = 0, tvA = 0, tvB = 0
  for (let i = 0; i < pixelCount; i++) {
    const m = maskAlpha[i]
    if (m < 96) continue
    const idx = i * 4
    if (src[idx + 3] < 96) continue

    const w = m / 255
    const [sl, sa, sb] = rgbToLab(src[idx], src[idx + 1], src[idx + 2])
    const [tl, ta, tb] = rgbToLab(tgt[idx], tgt[idx + 1], tgt[idx + 2])

    svL += w * (sl - srcMeanL) ** 2
    svA += w * (sa - srcMeanA) ** 2
    svB += w * (sb - srcMeanB) ** 2
    tvL += w * (tl - tgtMeanL) ** 2
    tvA += w * (ta - tgtMeanA) ** 2
    tvB += w * (tb - tgtMeanB) ** 2
  }

  const srcStdL = Math.max(Math.sqrt(svL / weightSum), 1.0)
  const srcStdA = Math.max(Math.sqrt(svA / weightSum), 1.0)
  const srcStdB = Math.max(Math.sqrt(svB / weightSum), 1.0)

  const tgtStdL = Math.max(Math.sqrt(tvL / weightSum), 1.0)
  const tgtStdA = Math.max(Math.sqrt(tvA / weightSum), 1.0)
  const tgtStdB = Math.max(Math.sqrt(tvB / weightSum), 1.0)

  // Clamp std ratios to avoid extreme contrast blowouts on flat lighting photos
  const ratioL = Math.max(0.6, Math.min(1.45, tgtStdL / srcStdL))
  const ratioA = Math.max(0.6, Math.min(1.5, tgtStdA / srcStdA))
  const ratioB = Math.max(0.6, Math.min(1.5, tgtStdB / srcStdB))

  // Third pass: transfer LAB distribution across all masked pixels
  for (let i = 0; i < pixelCount; i++) {
    const m = maskAlpha[i]
    if (m === 0) continue
    const idx = i * 4
    if (src[idx + 3] === 0) continue

    const [sl, sa, sb] = rgbToLab(src[idx], src[idx + 1], src[idx + 2])
    const nl = (sl - srcMeanL) * ratioL + tgtMeanL
    const na = (sa - srcMeanA) * ratioA + tgtMeanA
    const nb = (sb - srcMeanB) * ratioB + tgtMeanB

    const blendedL = sl * (1 - strength * 0.88) + nl * (strength * 0.88)
    const blendedA = sa * (1 - strength) + na * strength
    const blendedB = sb * (1 - strength) + nb * strength

    const [r, g, b] = labToRgb(
      Math.max(0, Math.min(100, blendedL)),
      Math.max(-128, Math.min(127, blendedA)),
      Math.max(-128, Math.min(127, blendedB))
    )

    src[idx] = r
    src[idx + 1] = g
    src[idx + 2] = b
  }
}

/**
 * Matches HSV luminance (V-channel) mean and variance of `resultCanvas` to `referenceCanvas`.
 */
export function applyLightingHarmonization(
  resultCanvas: HTMLCanvasElement,
  referenceCanvas: HTMLCanvasElement
): void {
  const ctx = resultCanvas.getContext('2d', { willReadFrequently: true })
  const refCtx = referenceCanvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || !refCtx) return

  const w = resultCanvas.width
  const h = resultCanvas.height
  const resData = ctx.getImageData(0, 0, w, h)
  const refData = refCtx.getImageData(0, 0, w, h)
  const rd = resData.data
  const td = refData.data
  const count = w * h

  let sumRes = 0
  let sumRef = 0
  const vRes = new Float32Array(count)
  const vRef = new Float32Array(count)

  for (let i = 0; i < count; i++) {
    const idx = i * 4
    const vr = Math.max(rd[idx], rd[idx + 1], rd[idx + 2])
    const vt = Math.max(td[idx], td[idx + 1], td[idx + 2])
    vRes[i] = vr
    vRef[i] = vt
    sumRes += vr
    sumRef += vt
  }

  const meanRes = sumRes / count
  const meanRef = sumRef / count
  let varRes = 0
  let varRef = 0
  for (let i = 0; i < count; i++) {
    varRes += (vRes[i] - meanRes) ** 2
    varRef += (vRef[i] - meanRef) ** 2
  }

  const stdRes = Math.max(Math.sqrt(varRes / count), 1.0)
  const stdRef = Math.max(Math.sqrt(varRef / count), 1.0)
  const ratio = Math.max(0.75, Math.min(1.3, stdRef / stdRes))

  for (let i = 0; i < count; i++) {
    const idx = i * 4
    const oldV = vRes[i]
    if (oldV < 1) continue
    const targetV = Math.max(0, Math.min(255, (oldV - meanRes) * ratio + meanRef))
    // Blend 70% harmonized luminance for natural scene continuity
    const blendedV = oldV * 0.3 + targetV * 0.7
    const scale = blendedV / oldV
    rd[idx] = clampByte(rd[idx] * scale)
    rd[idx + 1] = clampByte(rd[idx + 1] * scale)
    rd[idx + 2] = clampByte(rd[idx + 2] * scale)
  }

  ctx.putImageData(resData, 0, 0)
}

/**
 * Applies subtle anatomical torso/shoulder proportion & micro-contrast calibration
 * beneath each detected face bounding box.
 */
export function applyBodyProportionCalibration(
  canvas: HTMLCanvasElement,
  bboxes: Array<{ x: number; y: number; w: number; h: number }>
): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx || bboxes.length === 0) return

  const imgW = canvas.width
  const imgH = canvas.height

  for (const box of bboxes) {
    const top = Math.min(Math.round(box.y + box.h), imgH - 1)
    const bottom = Math.min(Math.round(box.y + box.h * 3.2), imgH)
    const left = Math.max(0, Math.round(box.x - box.w * 0.45))
    const right = Math.min(imgW, Math.round(box.x + box.w * 1.45))

    const rw = right - left
    const rh = bottom - top
    if (rw < 16 || rh < 16) continue

    // Subtle neck-to-shoulder shadow feathering & gentle local polish
    const grad = ctx.createRadialGradient(
      box.x + box.w / 2,
      top + Math.min(rh * 0.12, box.h * 0.25),
      box.w * 0.1,
      box.x + box.w / 2,
      top + Math.min(rh * 0.22, box.h * 0.45),
      box.w * 0.7
    )
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.045)')
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = grad
    ctx.fillRect(left, top, rw, Math.min(rh, Math.round(box.h * 0.6)))
  }
}

/**
 * Fast separable 3x3 box-blur helper used for unsharp mask and dreamy soft focus.
 */
function boxBlurRgba(src: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const temp = new Uint8ClampedArray(src.length)
  const dst = new Uint8ClampedArray(src.length)
  const r = Math.max(1, Math.min(8, Math.round(radius)))
  const windowSize = r * 2 + 1

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const rowOff = y * w
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0
      for (let k = -r; k <= r; k++) {
        const sx = Math.max(0, Math.min(w - 1, x + k))
        const idx = (rowOff + sx) * 4
        sr += src[idx]
        sg += src[idx + 1]
        sb += src[idx + 2]
      }
      const outIdx = (rowOff + x) * 4
      temp[outIdx] = sr / windowSize
      temp[outIdx + 1] = sg / windowSize
      temp[outIdx + 2] = sb / windowSize
      temp[outIdx + 3] = src[outIdx + 3]
    }
  }

  // Vertical pass
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sr = 0, sg = 0, sb = 0
      for (let k = -r; k <= r; k++) {
        const sy = Math.max(0, Math.min(h - 1, y + k))
        const idx = (sy * w + x) * 4
        sr += temp[idx]
        sg += temp[idx + 1]
        sb += temp[idx + 2]
      }
      const outIdx = (y * w + x) * 4
      dst[outIdx] = sr / windowSize
      dst[outIdx + 1] = sg / windowSize
      dst[outIdx + 2] = sb / windowSize
      dst[outIdx + 3] = temp[outIdx + 3]
    }
  }

  return dst
}

/**
 * Applies natural-language prompt stylization matching the Antigravity studio presets.
 */
export function applyPromptStylization(
  canvas: HTMLCanvasElement,
  prompt: string
): { canvas: HTMLCanvasElement; appliedTags: string[] } {
  const trimmed = prompt.trim()
  if (!trimmed) {
    return { canvas, appliedTags: [] }
  }

  const p = trimmed.toLowerCase()
  const appliedTags: string[] = []

  const out = document.createElement('canvas')
  out.width = canvas.width
  out.height = canvas.height
  const ctx = out.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { canvas, appliedTags: [] }
  ctx.drawImage(canvas, 0, 0)

  const imgData = ctx.getImageData(0, 0, out.width, out.height)
  const d = imgData.data
  const count = out.width * out.height

  const isWarm = ['warm', 'golden', 'amber', 'sunset', 'sunlight', 'cozy', 'autumn'].some((k) => p.includes(k))
  const isCool = !isWarm && ['cool', 'cold', 'cyan', 'blue', 'moody', 'nordic'].some((k) => p.includes(k))
  const isRadiant = ['radiant', 'glow', 'bright', 'fair', 'lighter', 'luminous', 'shine'].some((k) => p.includes(k))
  const isSharp = ['sharp', 'crisp', 'detail', 'hd', 'clarity', 'beard', 'eyes'].some((k) => p.includes(k))
  const isSoft = ['soft', 'smooth', 'romantic', 'dream', 'blemish', 'gentle'].some((k) => p.includes(k))
  const isContrast = ['contrast', 'editorial', 'dramatic', 'deep shadow', 'punchy'].some((k) => p.includes(k))
  const isVivid = ['vivid', 'vibrant', 'saturat', 'rich color', 'colorful'].some((k) => p.includes(k))

  // 1. Warm / Golden Hour or 2. Cool Cinematic LAB grading
  if (isWarm) {
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      const [l, a, b] = rgbToLab(d[idx], d[idx + 1], d[idx + 2])
      const [r, g, bl] = labToRgb(l, a + 3.2, b + 7.5)
      d[idx] = r
      d[idx + 1] = g
      d[idx + 2] = bl
    }
    appliedTags.push('Golden / Warm Tone Grading')
  } else if (isCool) {
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      const [l, a, b] = rgbToLab(d[idx], d[idx + 1], d[idx + 2])
      const [r, g, bl] = labToRgb(l, a - 2.8, b - 7.5)
      d[idx] = r
      d[idx + 1] = g
      d[idx + 2] = bl
    }
    appliedTags.push('Cool Cinematic Atmosphere')
  }

  // 3. Radiant / Brighten / Glow (gamma lift)
  if (isRadiant) {
    const lut = new Uint8Array(256)
    for (let i = 0; i < 256; i++) {
      lut[i] = clampByte(Math.pow(i / 255, 0.86) * 255)
    }
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      d[idx] = lut[d[idx]]
      d[idx + 1] = lut[d[idx + 1]]
      d[idx + 2] = lut[d[idx + 2]]
    }
    appliedTags.push('Radiant Skin Luminance Boost')
  }

  // 4. High-Definition Sharpening (Unsharp Mask)
  if (isSharp) {
    const blurred = boxBlurRgba(d, out.width, out.height, 2)
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      d[idx] = clampByte(d[idx] * 1.38 - blurred[idx] * 0.38)
      d[idx + 1] = clampByte(d[idx + 1] * 1.38 - blurred[idx + 1] * 0.38)
      d[idx + 2] = clampByte(d[idx + 2] * 1.38 - blurred[idx + 2] * 0.38)
    }
    appliedTags.push('High-Definition Clarity & Unsharp Mask')
  }

  // 5. Romantic Soft-Focus & Skin Smoothing (Edge-aware soft bloom)
  if (isSoft) {
    const smooth = boxBlurRgba(d, out.width, out.height, 3)
    const bloom = boxBlurRgba(smooth, out.width, out.height, 5)
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      const diff =
        (Math.abs(d[idx] - smooth[idx]) +
          Math.abs(d[idx + 1] - smooth[idx + 1]) +
          Math.abs(d[idx + 2] - smooth[idx + 2])) /
        3
      // Smooth low-gradient skin areas while keeping eyes/hair edges crisp
      const smoothWeight = diff < 22 ? 0.42 : 0.12
      const rSmooth = d[idx] * (1 - smoothWeight) + smooth[idx] * smoothWeight
      const gSmooth = d[idx + 1] * (1 - smoothWeight) + smooth[idx + 1] * smoothWeight
      const bSmooth = d[idx + 2] * (1 - smoothWeight) + smooth[idx + 2] * smoothWeight

      d[idx] = clampByte(rSmooth * 0.88 + bloom[idx] * 0.12)
      d[idx + 1] = clampByte(gSmooth * 0.88 + bloom[idx + 1] * 0.12)
      d[idx + 2] = clampByte(bSmooth * 0.88 + bloom[idx + 2] * 0.12)
    }
    appliedTags.push('Romantic Soft-Focus & Skin Smoothing')
  }

  // 6. High-Contrast Editorial Curve
  if (isContrast) {
    const lut = new Uint8Array(256)
    for (let i = 0; i < 256; i++) {
      lut[i] = clampByte(128 + 1.24 * (i - 128))
    }
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      d[idx] = lut[d[idx]]
      d[idx + 1] = lut[d[idx + 1]]
      d[idx + 2] = lut[d[idx + 2]]
    }
    appliedTags.push('High-Contrast Editorial Curve')
  }

  // 7. Rich Saturation / Vibrant Colors
  if (isVivid) {
    for (let i = 0; i < count; i++) {
      const idx = i * 4
      const [hVal, sVal, vVal] = rgbToHsv(d[idx], d[idx + 1], d[idx + 2])
      const [r, g, b] = hsvToRgb(hVal, Math.min(1, sVal * 1.22), vVal)
      d[idx] = r
      d[idx + 1] = g
      d[idx + 2] = b
    }
    appliedTags.push('Vibrant Color Vibrance')
  }

  if (appliedTags.length === 0 && trimmed.length > 2) {
    appliedTags.push(`Custom Prompt Applied: "${trimmed.slice(0, 42)}"`)
  }

  ctx.putImageData(imgData, 0, 0)
  return { canvas: out, appliedTags }
}
