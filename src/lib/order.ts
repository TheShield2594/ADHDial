/** Pure helpers for lists she puts in her own order. */

/** `ids` with `id` moved `delta` places (clamped), or null when it can't move. */
export function moved(ids: string[], id: string, delta: number): string[] | null {
  const from = ids.indexOf(id)
  const to = Math.min(ids.length - 1, Math.max(0, from + delta))
  if (from < 0 || from === to) return null
  const next = [...ids]
  next.splice(from, 1)
  next.splice(to, 0, id)
  return next
}

/** `ids` with `id` placed just before `beforeId` (or last when null). */
export function placed(ids: string[], id: string, beforeId: string | null): string[] {
  const rest = ids.filter((x) => x !== id)
  const at = beforeId ? rest.indexOf(beforeId) : -1
  rest.splice(at < 0 ? rest.length : at, 0, id)
  return rest
}
