/** v4 only adds optional data: services, structure, markings, animation, films, the building code. Nothing to convert. */
export function toV4(p: Record<string, unknown>): Record<string, unknown> {
  return { ...p, films: p.films ?? [] };
}
