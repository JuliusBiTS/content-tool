/**
 * Poster colours come out of the sampler as muddy averages. For buttons and
 * glows they are turned into a saturated tone of the same hue that is dark
 * enough for white text.
 */
const MAX_LUMINANCE = 0.2 // ≈ 4.2 : 1 against white

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

export const luminance = ([r, g, b]: number[]): number =>
  0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)

function toHsl([r, g, b]: number[]): [number, number, number] {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

function toRgb(h: number, s: number, l: number): number[] {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)]
}

export const parseHex = (hex: string): number[] | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) : null
}

const hexOf = (rgb: number[]) => '#' + rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')

export function richAccent(hex: string): string {
  const rgb = parseHex(hex)
  if (!rgb) return hex
  const [h, s, l] = toHsl(rgb)
  // a grey poster stays neutral instead of turning into a random colour
  const sat = s < 0.08 ? s : Math.min(0.82, Math.max(0.55, s * 1.4))
  let light = Math.min(0.52, Math.max(0.4, l))
  while (light > 0.2 && luminance(toRgb(h, sat, light)) > MAX_LUMINANCE) light -= 0.01
  return hexOf(toRgb(h, sat, light))
}
