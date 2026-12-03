// Floyd–Steinberg error diffusion against the fixed xterm 256-colour palette.

type Rgb = readonly [number, number, number]

const ANSI_16: Rgb[] = [
  [0, 0, 0],
  [128, 0, 0],
  [0, 128, 0],
  [128, 128, 0],
  [0, 0, 128],
  [128, 0, 128],
  [0, 128, 128],
  [192, 192, 192],
  [128, 128, 128],
  [255, 0, 0],
  [0, 255, 0],
  [255, 255, 0],
  [0, 0, 255],
  [255, 0, 255],
  [0, 255, 255],
  [255, 255, 255],
]
const CUBE_LEVELS = [0, 95, 135, 175, 215, 255]

const PALETTE: Rgb[] = [
  ...ANSI_16,
  ...CUBE_LEVELS.flatMap((r) => CUBE_LEVELS.flatMap((g) => CUBE_LEVELS.map((b): Rgb => [r, g, b]))),
  ...Array.from({ length: 24 }, (_, i): Rgb => [8 + i * 10, 8 + i * 10, 8 + i * 10]),
]
const FLAT_PALETTE = Uint8Array.from(PALETTE.flat())

// Weighted RGB distance; green dominates perceived brightness.
function nearest(r: number, g: number, b: number): number {
  let best = 0
  let bestDist = Infinity
  for (let k = 0; k < PALETTE.length; k++) {
    const [pr, pg, pb] = PALETTE[k]
    const d = 2 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 3 * (b - pb) ** 2
    if (d < bestDist) {
      bestDist = d
      best = k
    }
  }
  return best
}

// Nearest-colour lookup on a 5-bit-per-channel grid so the per-pixel cost is O(1). Built on first
// use rather than at import to keep server startup fast. Any lookup imprecision is corrected by the
// error diffusion, since error is measured against the colour actually written.
const LUT_BITS = 5
const SHIFT = 8 - LUT_BITS
let lut: Uint8Array | undefined

function getLut(): Uint8Array {
  if (lut) return lut
  lut = new Uint8Array(1 << (3 * LUT_BITS))
  const center = (v: number) => (v << SHIFT) + (1 << (SHIFT - 1))
  for (let r = 0; r < 1 << LUT_BITS; r++) {
    for (let g = 0; g < 1 << LUT_BITS; g++) {
      for (let b = 0; b < 1 << LUT_BITS; b++) {
        lut[(r << (2 * LUT_BITS)) | (g << LUT_BITS) | b] = nearest(center(r), center(g), center(b))
      }
    }
  }
  return lut
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

function diffuse(px: Float32Array, j: number, er: number, eg: number, eb: number, f: number) {
  px[j] += er * f
  px[j + 1] += eg * f
  px[j + 2] += eb * f
}

// `src` is packed 8-bit RGB (3 channels). Returns a new buffer of the same layout.
export function ditherToPalette(src: Uint8Array, width: number, height: number): Uint8Array {
  const table = getLut()
  const px = Float32Array.from(src)
  const out = new Uint8Array(src.length)
  const row = width * 3

  for (let y = 0; y < height; y++) {
    const hasBelow = y + 1 < height
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3
      // Clamping keeps accumulated error from running away in areas the palette cannot match.
      const r = clamp(px[i])
      const g = clamp(px[i + 1])
      const b = clamp(px[i + 2])
      const k =
        table[((r >> SHIFT) << (2 * LUT_BITS)) | ((g >> SHIFT) << LUT_BITS) | (b >> SHIFT)] * 3
      out[i] = FLAT_PALETTE[k]
      out[i + 1] = FLAT_PALETTE[k + 1]
      out[i + 2] = FLAT_PALETTE[k + 2]

      const er = r - out[i]
      const eg = g - out[i + 1]
      const eb = b - out[i + 2]
      // Floyd–Steinberg weights: right 7/16, below-left 3/16, below 5/16, below-right 1/16.
      const hasRight = x + 1 < width
      if (hasRight) diffuse(px, i + 3, er, eg, eb, 7 / 16)
      if (hasBelow) {
        if (x > 0) diffuse(px, i + row - 3, er, eg, eb, 3 / 16)
        diffuse(px, i + row, er, eg, eb, 5 / 16)
        if (hasRight) diffuse(px, i + row + 3, er, eg, eb, 1 / 16)
      }
    }
  }
  return out
}
