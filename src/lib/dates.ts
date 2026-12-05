/** A picked calendar day ("YYYY-MM-DD") as a timestamp: local noon, never in the future. */
export function dayToIso(day: string, now = new Date()): string {
  const [y, m, d] = day.split('-').map(Number)
  const noon = new Date(y, m - 1, d, 12, 0, 0)
  return (noon > now ? now : noon).toISOString()
}
