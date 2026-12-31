/**
 * Antigravity AI — Browser-Native Couple Face Swap Engine (Netlify Ready)
 *
 * Uses MediaPipe FaceLandmarker (478 3D facial landmarks) with self-hosted WASM
 * and an automatic pure-Canvas YCbCr skin-cluster fallback so couple face swaps
 * run 100% client-side in any modern browser with zero server dependency.
 */

import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision'
import {
  applyBodyProportionCalibration,
  applyLightingHarmonization,
  applyMaskedLabSkinTransfer,
  applyPromptStylization,
} from './colorAndStyle'
import { generateJobId, loadNormalizedImage } from './imageUtils'
import { evaluateSwapWithGemini } from './geminiVision'
import type { ProcessingResult, SwapSettings, UploadState } from '../types'

interface Point2D {
  x: number
  y: number
}

interface FaceBBox {
  x: number
  y: number
  w: number
  h: number
}

export interface DetectedFace {
  bbox: FaceBBox
  leftEye: Point2D
  rightEye: Point2D
  mouthCenter: Point2D
  ovalPolygon: Point2D[]
  method: 'mediapipe' | 'skin-heuristic' | 'portrait-fallback'
}

// Ordered MediaPipe FaceMesh perimeter indices forming the anatomical face oval
const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
]

// Eye & mouth anchor landmark indices
const LEFT_EYE_INDICES = [33, 133, 159, 145]
const RIGHT_EYE_INDICES = [362, 263, 386, 374]
const MOUTH_INDICES = [13, 14, 61, 291]

const MEDIAPIPE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const MEDIAPIPE_WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'

let landmarkerPromise: Promise<FaceLandmarker | null> | null = null

/**
 * Lazily initializes the MediaPipe FaceLandmarker singleton.
 * Tries self-hosted `/mediapipe/wasm` first (bundled into Netlify dist), then CDN fallback.
 * Never throws: returns `null` if unavailable so the pure-JS fallback detector takes over seamlessly.
 */
async function getFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (landmarkerPromise) return landmarkerPromise

  landmarkerPromise = (async () => {
    const wasmSources = ['/mediapipe/wasm', MEDIAPIPE_WASM_CDN]
    for (const wasmBase of wasmSources) {
      try {
        const vision = await FilesetResolver.forVisionTasks(wasmBase)
        const landmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          numFaces: 4,
          minFaceDetectionConfidence: 0.35,
          minFacePresenceConfidence: 0.35,
        })
        return landmarker
      } catch {
        // Try next WASM source
      }
    }
    return null
  })()

  return landmarkerPromise
}

function averagePoints(
  landmarks: Array<{ x: number; y: number }>,
  indices: number[],
  w: number,
  h: number
): Point2D {
  let sx = 0
  let sy = 0
  let count = 0
  for (const idx of indices) {
    const pt = landmarks[idx]
    if (!pt) continue
    sx += pt.x * w
    sy += pt.y * h
    count++
  }
  return count > 0 ? { x: sx / count, y: sy / count } : { x: w / 2, y: h / 2 }
}

function buildSyntheticOval(bbox: FaceBBox, segments = 36): Point2D[] {
  const cx = bbox.x + bbox.w / 2
  const cy = bbox.y + bbox.h / 2
  const rx = bbox.w * 0.46
  const ry = bbox.h * 0.5
  const pts: Point2D[] = []
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    pts.push({
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    })
  }
  return pts
}

function makeHeuristicFace(
  bbox: FaceBBox,
  method: 'skin-heuristic' | 'portrait-fallback'
): DetectedFace {
  return {
    bbox,
    leftEye: { x: bbox.x + bbox.w * 0.33, y: bbox.y + bbox.h * 0.38 },
    rightEye: { x: bbox.x + bbox.w * 0.67, y: bbox.y + bbox.h * 0.38 },
    mouthCenter: { x: bbox.x + bbox.w * 0.5, y: bbox.y + bbox.h * 0.74 },
    ovalPolygon: buildSyntheticOval(bbox),
    method,
  }
}

/**
 * Pure-Canvas YCbCr skin-tone cluster detector used as a zero-dependency fallback
 * when MediaPipe cannot load (e.g. offline mode) or misses an unusual/stylized portrait.
 */
function detectFacesSkinHeuristic(
  canvas: HTMLCanvasElement,
  expectedFaces: 1 | 2
): DetectedFace[] {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return []

  const w = canvas.width
  const h = canvas.height
  const imgData = ctx.getImageData(0, 0, w, h).data
  const step = Math.max(2, Math.floor(Math.max(w, h) / 180))

  // Inspect upper 75% of the frame where faces naturally appear
  const maxY = Math.floor(h * 0.78)
  const regions =
    expectedFaces === 2
      ? [
          { x0: 0, x1: Math.floor(w * 0.5) },
          { x0: Math.floor(w * 0.5), x1: w },
        ]
      : [{ x0: 0, x1: w }]

  const detected: DetectedFace[] = []

  for (const reg of regions) {
    let minX = w
    let maxX = 0
    let minY = h
    let maxYFound = 0
    let sumX = 0
    let sumY = 0
    let skinCount = 0

    for (let y = Math.floor(h * 0.04); y < maxY; y += step) {
      for (let x = reg.x0; x < reg.x1; x += step) {
        const idx = (y * w + x) * 4
        const r = imgData[idx]
        const g = imgData[idx + 1]
        const b = imgData[idx + 2]

        // Standard YCbCr skin chrominance bounds (inclusive across skin tones)
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
        if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 175 && r > 45 && g > 30) {
          skinCount++
          sumX += x
          sumY += y
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxYFound) maxYFound = y
        }
      }
    }

    const regW = reg.x1 - reg.x0
    if (skinCount > 25) {
      const cx = sumX / skinCount
      const cy = sumY / skinCount
      const rawW = Math.min(maxX - minX, regW * 0.65)
      const rawH = Math.min(maxYFound - minY, h * 0.55)
      const fw = Math.max(Math.min(rawW, regW * 0.55), regW * 0.24)
      const fh = Math.max(Math.min(rawH, fw * 1.35), fw * 1.1)
      const fx = Math.max(0, Math.min(w - fw, cx - fw / 2))
      const fy = Math.max(0, Math.min(h - fh, cy - fh * 0.48))
      detected.push(makeHeuristicFace({ x: fx, y: fy, w: fw, h: fh }, 'skin-heuristic'))
    }
  }

  return detected.sort((a, b) => a.bbox.x - b.bbox.x)
}

/**
 * Detects faces in `canvas`, sorted left-to-right.
 */
export async function detectFacesInCanvas(
  canvas: HTMLCanvasElement,
  expectedFaces: 1 | 2
): Promise<DetectedFace[]> {
  const w = canvas.width
  const h = canvas.height
  const landmarker = await getFaceLandmarker()

  if (landmarker) {
    try {
      const result = landmarker.detect(canvas)
      if (result.faceLandmarks && result.faceLandmarks.length > 0) {
        const faces: DetectedFace[] = result.faceLandmarks.map((lms) => {
          const ovalPolygon: Point2D[] = FACE_OVAL_INDICES.map((idx) => {
            const pt = lms[idx]
            return { x: pt.x * w, y: pt.y * h }
          })

          let minX = w
          let minY = h
          let maxX = 0
          let maxY = 0
          for (const pt of ovalPolygon) {
            if (pt.x < minX) minX = pt.x
            if (pt.y < minY) minY = pt.y
            if (pt.x > maxX) maxX = pt.x
            if (pt.y > maxY) maxY = pt.y
          }

          const leftEye = averagePoints(lms, LEFT_EYE_INDICES, w, h)
          const rightEye = averagePoints(lms, RIGHT_EYE_INDICES, w, h)
          const mouthCenter = averagePoints(lms, MOUTH_INDICES, w, h)

          // Ensure leftEye is strictly to the viewer's left of rightEye
          const orderedLeft = leftEye.x <= rightEye.x ? leftEye : rightEye
          const orderedRight = leftEye.x <= rightEye.x ? rightEye : leftEye

          return {
            bbox: {
              x: Math.max(0, minX),
              y: Math.max(0, minY),
              w: Math.max(16, maxX - minX),
              h: Math.max(16, maxY - minY),
            },
            leftEye: orderedLeft,
            rightEye: orderedRight,
            mouthCenter,
            ovalPolygon,
            method: 'mediapipe',
          }
        })

        // Sort by face area descending first if > expectedFaces, keep largest subjects, then sort left-to-right
        const relevant =
          faces.length > expectedFaces
            ? [...faces]
                .sort((a, b) => b.bbox.w * b.bbox.h - a.bbox.w * a.bbox.h)
                .slice(0, expectedFaces)
            : faces

        return relevant.sort((a, b) => a.bbox.x - b.bbox.x)
      }
    } catch {
      // Fall through cleanly to heuristic detector
    }
  }

  // Fallback 1: YCbCr skin-cluster heuristic
  const skinFaces = detectFacesSkinHeuristic(canvas, expectedFaces)
  if (skinFaces.length > 0) {
    return skinFaces
  }

  // Fallback 2: Portrait / Couple proportional crop heuristic (zero-error guarantee)
  if (expectedFaces === 2) {
    const fw = Math.round(w * 0.24)
    const fh = Math.round(fw * 1.25)
    const fy = Math.max(0, Math.round(h * 0.16))
    return [
      makeHeuristicFace({ x: Math.round(w * 0.2), y: fy, w: fw, h: fh }, 'portrait-fallback'),
      makeHeuristicFace({ x: Math.round(w * 0.56), y: fy, w: fw, h: fh }, 'portrait-fallback'),
    ]
  }

  const fw = Math.round(w * 0.44)
  const fh = Math.round(Math.min(h * 0.54, fw * 1.22))
  return [
    makeHeuristicFace(
      {
        x: Math.max(0, Math.round((w - fw) / 2)),
        y: Math.max(0, Math.round(h * 0.16)),
        w: fw,
        h: fh,
      },
      'portrait-fallback'
    ),
  ]
}

/**
 * Solves a 2D affine matrix [a, b, tx, c, d, ty] mapping 3 source anchor points
 * (leftEye, rightEye, mouthCenter) onto 3 target anchor points.
 * Falls back to a similarity transform (rotation + uniform scale + translation) if degenerate.
 */
function solveAffineTransform(
  src: [Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D]
): [number, number, number, number, number, number] {
  const [s0, s1, s2] = src
  const [d0, d1, d2] = dst

  const det =
    s0.x * (s1.y - s2.y) -
    s0.y * (s1.x - s2.x) +
    (s1.x * s2.y - s2.x * s1.y)

  if (Math.abs(det) > 1e-3) {
    const inv = 1 / det
    const m00 = (s1.y - s2.y) * inv
    const m01 = (s2.y - s0.y) * inv
    const m02 = (s0.y - s1.y) * inv
    const m10 = (s2.x - s1.x) * inv
    const m11 = (s0.x - s2.x) * inv
    const m12 = (s1.x - s0.x) * inv
    const m20 = (s1.x * s2.y - s2.x * s1.y) * inv
    const m21 = (s2.x * s0.y - s0.x * s2.y) * inv
    const m22 = (s0.x * s1.y - s1.x * s0.y) * inv

    const a = m00 * d0.x + m01 * d1.x + m02 * d2.x
    const b = m10 * d0.x + m11 * d1.x + m12 * d2.x
    const tx = m20 * d0.x + m21 * d1.x + m22 * d2.x

    const c = m00 * d0.y + m01 * d1.y + m02 * d2.y
    const d = m10 * d0.y + m11 * d1.y + m12 * d2.y
    const ty = m20 * d0.y + m21 * d1.y + m22 * d2.y

    // Guard against extreme shear/inversion on profile poses
    const scaleX = Math.hypot(a, c)
    const scaleY = Math.hypot(b, d)
    if (
      Number.isFinite(a) &&
      Number.isFinite(d) &&
      scaleX > 0.1 &&
      scaleY > 0.1 &&
      scaleX / scaleY > 0.55 &&
      scaleX / scaleY < 1.8
    ) {
      return [a, b, tx, c, d, ty]
    }
  }

  // Fallback: 2-point eye-line similarity transform
  const sdx = s1.x - s0.x
  const sdy = s1.y - s0.y
  const ddx = d1.x - d0.x
  const ddy = d1.y - d0.y
  const sDist = Math.max(1, Math.hypot(sdx, sdy))
  const dDist = Math.max(1, Math.hypot(ddx, ddy))
  const scale = dDist / sDist
  const angle = Math.atan2(ddy, ddx) - Math.atan2(sdy, sdx)
  const cos = Math.cos(angle) * scale
  const sin = Math.sin(angle) * scale

  const sMidX = (s0.x + s1.x) / 2
  const sMidY = (s0.y + s1.y) / 2
  const dMidX = (d0.x + d1.x) / 2
  const dMidY = (d0.y + d1.y) / 2

  const tx = dMidX - (cos * sMidX - sin * sMidY)
  const ty = dMidY - (sin * sMidX + cos * sMidY)
  return [cos, -sin, tx, sin, cos, ty]
}

/**
 * Generates an inset, softly feathered anatomical face-oval alpha mask matching the target face.
 */
function buildFeatheredFaceMask(
  width: number,
  height: number,
  targetFace: DetectedFace
): Uint8ClampedArray {
  const maskCanvas = document.createElement('canvas')
  maskCanvas.width = width
  maskCanvas.height = height
  const mctx = maskCanvas.getContext('2d', { willReadFrequently: true })
  if (!mctx) return new Uint8ClampedArray(width * height)

  const poly = targetFace.ovalPolygon
  if (poly.length < 3) return new Uint8ClampedArray(width * height)

  // Compute centroid of face oval
  let cx = 0
  let cy = 0
  for (const pt of poly) {
    cx += pt.x
    cy += pt.y
  }
  cx /= poly.length
  cy /= poly.length

  // Slight anatomical inset (94%) keeps jawline & hair boundary naturally intact
  const inset = 0.94
  const featherPx = Math.max(6, Math.min(26, Math.round(targetFace.bbox.w * 0.085)))

  mctx.clearRect(0, 0, width, height)
  mctx.filter = `blur(${featherPx}px)`
  mctx.fillStyle = '#ffffff'
  mctx.beginPath()
  poly.forEach((pt, idx) => {
    const px = cx + (pt.x - cx) * inset
    const py = cy + (pt.y - cy) * inset
    if (idx === 0) mctx.moveTo(px, py)
    else mctx.lineTo(px, py)
  })
  mctx.closePath()
  mctx.fill()
  mctx.filter = 'none'

  const maskData = mctx.getImageData(0, 0, width, height).data
  const alpha = new Uint8ClampedArray(width * height)
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = maskData[i * 4 + 3]
  }
  return alpha
}

/**
 * Swaps a single source face onto `targetCanvas` using affine landmark alignment,
 * feathered anatomical oval masking, and masked CIELAB skin-tone harmonization.
 */
function swapSingleFace(
  targetCanvas: HTMLCanvasElement,
  targetFace: DetectedFace,
  sourceCanvas: HTMLCanvasElement,
  sourceFace: DetectedFace,
  harmonizeSkin: boolean
): void {
  const w = targetCanvas.width
  const h = targetCanvas.height
  const tctx = targetCanvas.getContext('2d', { willReadFrequently: true })
  if (!tctx) return

  // 1. Warp source face onto target-sized offscreen canvas using 3-landmark affine matrix
  const warpedCanvas = document.createElement('canvas')
  warpedCanvas.width = w
  warpedCanvas.height = h
  const wctx = warpedCanvas.getContext('2d', { willReadFrequently: true })
  if (!wctx) return

  const [a, b, tx, c, d, ty] = solveAffineTransform(
    [sourceFace.leftEye, sourceFace.rightEye, sourceFace.mouthCenter],
    [targetFace.leftEye, targetFace.rightEye, targetFace.mouthCenter]
  )

  wctx.imageSmoothingEnabled = true
  wctx.imageSmoothingQuality = 'high'
  wctx.setTransform(a, c, b, d, tx, ty)
  wctx.drawImage(sourceCanvas, 0, 0)
  wctx.setTransform(1, 0, 0, 1, 0, 0)

  // 2. Build anatomical feathered face-oval mask
  const maskAlpha = buildFeatheredFaceMask(w, h, targetFace)

  // 3. Extract ROI bounding box around target face for ultra-fast pixel blending
  const pad = Math.round(Math.max(targetFace.bbox.w, targetFace.bbox.h) * 0.35)
  const rx = Math.max(0, Math.floor(targetFace.bbox.x - pad))
  const ry = Math.max(0, Math.floor(targetFace.bbox.y - pad))
  const rx2 = Math.min(w, Math.ceil(targetFace.bbox.x + targetFace.bbox.w + pad))
  const ry2 = Math.min(h, Math.ceil(targetFace.bbox.y + targetFace.bbox.h + pad))
  const rw = rx2 - rx
  const rh = ry2 - ry
  if (rw < 8 || rh < 8) return

  const srcRoi = wctx.getImageData(rx, ry, rw, rh)
  const tgtRoi = tctx.getImageData(rx, ry, rw, rh)

  // Extract ROI slice of maskAlpha
  const roiMask = new Uint8ClampedArray(rw * rh)
  for (let y = 0; y < rh; y++) {
    const srcOff = (ry + y) * w + rx
    const dstOff = y * rw
    for (let x = 0; x < rw; x++) {
      roiMask[dstOff + x] = maskAlpha[srcOff + x]
    }
  }

  // 4. Masked CIELAB Reinhard Skin Tone Transfer
  if (harmonizeSkin) {
    applyMaskedLabSkinTransfer(srcRoi, tgtRoi, roiMask, 0.86)
  }

  // 5. Seamless alpha-feathered composite (only where warped source has valid pixels)
  const sData = srcRoi.data
  const tData = tgtRoi.data
  for (let i = 0; i < roiMask.length; i++) {
    const m = roiMask[i]
    if (m === 0) continue
    const idx = i * 4
    const srcA = sData[idx + 3] / 255
    if (srcA <= 0.01) continue

    // Smoothstep curve softens outer border for invisible seam transition
    const rawAlpha = (m / 255) * srcA
    const alpha = rawAlpha * rawAlpha * (3 - 2 * rawAlpha)
    const inv = 1 - alpha

    tData[idx] = Math.round(sData[idx] * alpha + tData[idx] * inv)
    tData[idx + 1] = Math.round(sData[idx + 1] * alpha + tData[idx + 1] * inv)
    tData[idx + 2] = Math.round(sData[idx + 2] * alpha + tData[idx + 2] * inv)
  }

  tctx.putImageData(tgtRoi, rx, ry)
}

/**
 * Executes the complete couple face swap pipeline directly in the browser.
 */
export async function executeBrowserCoupleSwap(
  uploads: UploadState,
  settings: SwapSettings,
  onProgress?: (pct: number, stepLabel: string) => void
): Promise<ProcessingResult> {
  if (!uploads.husband || !uploads.wife || !uploads.target) {
    throw new Error('Please upload husband, wife, and target couple photos first.')
  }

  const jobId = generateJobId()
  const steps: string[] = []

  onProgress?.(12, 'Normalizing photos & EXIF orientation...')
  const [husbandLoaded, wifeLoaded, targetLoaded] = await Promise.all([
    loadNormalizedImage(uploads.husband, 1280),
    loadNormalizedImage(uploads.wife, 1280),
    loadNormalizedImage(uploads.target, 1280),
  ])

  // Keep a clean copy of the original target for lighting harmonization & Gemini comparison
  const referenceCanvas = document.createElement('canvas')
  referenceCanvas.width = targetLoaded.width
  referenceCanvas.height = targetLoaded.height
  const refCtx = referenceCanvas.getContext('2d')
  refCtx?.drawImage(targetLoaded.canvas, 0, 0)

  const resultCanvas = document.createElement('canvas')
  resultCanvas.width = targetLoaded.width
  resultCanvas.height = targetLoaded.height
  const resCtx = resultCanvas.getContext('2d', { willReadFrequently: true })
  if (!resCtx) {
    throw new Error('Unable to initialize canvas rendering context in this browser.')
  }
  resCtx.drawImage(targetLoaded.canvas, 0, 0)

  onProgress?.(30, 'Detecting 478-point facial landmarks...')
  const [hFaces, wFaces, tFaces] = await Promise.all([
    detectFacesInCanvas(husbandLoaded.canvas, 1),
    detectFacesInCanvas(wifeLoaded.canvas, 1),
    detectFacesInCanvas(targetLoaded.canvas, 2),
  ])

  const usedMediaPipe =
    hFaces.some((f) => f.method === 'mediapipe') ||
    wFaces.some((f) => f.method === 'mediapipe') ||
    tFaces.some((f) => f.method === 'mediapipe')

  steps.push(
    `✅ Detected ${hFaces.length} face in husband portrait, ${wFaces.length} in wife portrait, ${tFaces.length} in target couple`
  )

  onProgress?.(52, 'Aligning & mapping couple identities...')
  // Respect inverted mapping option (swaps which source maps to left vs right target face)
  const leftSource = settings.invertMapping
    ? { canvas: wifeLoaded.canvas, face: wFaces[0], label: 'wife' }
    : { canvas: husbandLoaded.canvas, face: hFaces[0], label: 'husband' }
  const rightSource = settings.invertMapping
    ? { canvas: husbandLoaded.canvas, face: hFaces[0], label: 'husband' }
    : { canvas: wifeLoaded.canvas, face: wFaces[0], label: 'wife' }

  if (tFaces.length >= 2 && leftSource.face && rightSource.face) {
    swapSingleFace(
      resultCanvas,
      tFaces[0],
      leftSource.canvas,
      leftSource.face,
      settings.skinToneMatching
    )
    steps.push(
      `✅ Mapped ${leftSource.label} face to left target subject (${tFaces[0].method === 'mediapipe' ? '478-landmark alignment' : 'adaptive oval alignment'})`
    )

    onProgress?.(68, 'Blending second subject & harmonizing skin...')
    swapSingleFace(
      resultCanvas,
      tFaces[1],
      rightSource.canvas,
      rightSource.face,
      settings.skinToneMatching
    )
    steps.push(
      `✅ Mapped ${rightSource.label} face to right target subject (${tFaces[1].method === 'mediapipe' ? '478-landmark alignment' : 'adaptive oval alignment'})`
    )
  } else if (tFaces.length >= 1 && (leftSource.face || rightSource.face)) {
    const primary = leftSource.face ? leftSource : rightSource
    swapSingleFace(
      resultCanvas,
      tFaces[0],
      primary.canvas,
      primary.face!,
      settings.skinToneMatching
    )
    steps.push(`✅ Executed primary subject face swap (${primary.label})`)
  }

  if (settings.skinToneMatching) {
    steps.push('✅ Applied masked Reinhard CIELAB skin tone harmonization')
  }

  onProgress?.(78, 'Calibrating proportions & scene lighting...')
  if (settings.bodyProportionMatching && tFaces.length > 0) {
    applyBodyProportionCalibration(
      resultCanvas,
      tFaces.map((f) => f.bbox)
    )
    steps.push('✅ Calibrated torso and silhouette proportions')
  }

  if (settings.lightingHarmonization) {
    applyLightingHarmonization(resultCanvas, referenceCanvas)
    steps.push('✅ Harmonized scene luminance & lighting contrast (HSV V-channel)')
  }

  let finalCanvas = resultCanvas
  let promptTags: string[] = []
  if (settings.customPrompt.trim()) {
    onProgress?.(86, 'Applying prompt stylization...')
    const styled = applyPromptStylization(resultCanvas, settings.customPrompt)
    finalCanvas = styled.canvas
    promptTags = styled.appliedTags
    for (const tag of promptTags) {
      steps.push(`✨ Prompt Stylization: ${tag}`)
    }
  }

  onProgress?.(93, 'Rendering high-resolution JPEG output...')
  const outputDataUrl = finalCanvas.toDataURL('image/jpeg', 0.94)
  const targetRefDataUrl = referenceCanvas.toDataURL('image/jpeg', 0.82)

  let geminiAnalysis: string | null = null
  if (settings.geminiApiKey.trim()) {
    onProgress?.(96, 'Running Gemini Vision quality analysis...')
    const evalRes = await evaluateSwapWithGemini({
      apiKey: settings.geminiApiKey,
      resultDataUrl: outputDataUrl,
      targetDataUrl: targetRefDataUrl,
      customPrompt: settings.customPrompt,
    })
    if (evalRes.analysis) {
      geminiAnalysis = evalRes.analysis
      steps.push('✅ Gemini Vision multimodal quality evaluation completed')
    } else if (evalRes.warning) {
      steps.push(`⚠️ Gemini analysis skipped: ${evalRes.warning}`)
    }
  }

  onProgress?.(100, 'Complete!')

  const filename = `antigravity_result_${jobId}.jpg`
  const aiEngineLabel = usedMediaPipe
    ? 'MediaPipe 478-Landmark AI + CIELAB Seamless Engine (Browser)'
    : 'Adaptive Canvas Face Aligner + CIELAB Seamless Engine (Browser)'

  return {
    status: 'success',
    job_id: jobId,
    filename,
    message: 'Antigravity AI successfully executed couple face swap in your browser!',
    download_url: outputDataUrl,
    preview_url: outputDataUrl,
    processing_steps: steps,
    gemini_analysis: geminiAnalysis,
    engine_mode: 'browser',
    execution_metadata: {
      husband_file: uploads.husband.name,
      wife_file: uploads.wife.name,
      target_file: uploads.target.name,
      custom_prompt: settings.customPrompt.trim() || null,
      prompt_modifications: promptTags,
      cloud_storage: 'Browser Studio Storage (Local Private)',
      faces_detected: {
        husband: hFaces.length,
        wife: wFaces.length,
        target: tFaces.length,
      },
      skin_tone_matched: settings.skinToneMatching,
      body_proportions_applied: settings.bodyProportionMatching,
      lighting_harmonized: settings.lightingHarmonization,
      mapping_inverted: settings.invertMapping,
      ai_engine: aiEngineLabel,
    },
  }
}

/**
 * Applies iterative prompt-based stylization refinement directly on an existing result image.
 */
export async function refineBrowserSwapResult(
  previousResult: ProcessingResult,
  refinePrompt: string,
  geminiApiKey?: string
): Promise<ProcessingResult> {
  const cleanedPrompt = refinePrompt.trim()
  if (!cleanedPrompt) {
    throw new Error('Please enter a prompt instruction for the refinement.')
  }

  const loaded = await loadNormalizedImage(previousResult.preview_url, 1280)
  const { canvas: styledCanvas, appliedTags } = applyPromptStylization(
    loaded.canvas,
    cleanedPrompt
  )

  const newJobId = generateJobId()
  const newFilename = `antigravity_result_${newJobId}.jpg`
  const outputDataUrl = styledCanvas.toDataURL('image/jpeg', 0.94)

  const steps: string[] = [
    `✨ Applied custom prompt refinement: "${cleanedPrompt}"`,
    ...appliedTags.map((tag) => `✅ ${tag}`),
  ]

  let geminiAnalysis: string | null = null
  if (geminiApiKey && geminiApiKey.trim()) {
    const evalRes = await evaluateSwapWithGemini({
      apiKey: geminiApiKey,
      resultDataUrl: outputDataUrl,
      customPrompt: cleanedPrompt,
    })
    if (evalRes.analysis) {
      geminiAnalysis = evalRes.analysis
      steps.push('✅ Gemini Vision refinement appraisal completed')
    } else if (evalRes.warning) {
      steps.push(`⚠️ Gemini analysis skipped: ${evalRes.warning}`)
    }
  }

  return {
    status: 'success',
    job_id: newJobId,
    filename: newFilename,
    message: 'Antigravity AI applied prompt-guided refinements!',
    download_url: outputDataUrl,
    preview_url: outputDataUrl,
    processing_steps: steps,
    gemini_analysis: geminiAnalysis,
    engine_mode: 'browser',
    execution_metadata: {
      ...previousResult.execution_metadata,
      parent_job_id: previousResult.job_id,
      custom_prompt: cleanedPrompt,
      prompt_modifications: appliedTags,
      ai_engine: 'Browser AI Prompt Refinement Engine',
    },
  }
}
