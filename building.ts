export type Grade = 'light' | 'heavy'
export const axes = [0, 3, 6, 9, 12, 15, 18]
export const stories = 4
export const foundations = new Map([[0, 320], [2, 710], [4, 790], [6, 385]])
export const floorHeight = 3
export const stripWidth = 3
export const buildingBudget = 38000
export const fixedFloorCost = 8400
export const slab = { thickness: 0.2, unitWeight: 25, finishes: 1.5, occupancy: 2, archive: 8 }
export const beamProfiles = {
  light: { area: 0.007, inertia: 0.00015, moment: 230, price: 210 },
  heavy: { area: 0.014, inertia: 0.00067, moment: 650, price: 360 },
}
export const columnProfiles = {
  light: { area: 0.005, compression: 280, price: 150 },
  heavy: { area: 0.009, compression: 900, price: 260 },
}
const modulus = 200e6
const steelWeight = 78.5

export interface Patch { start: number; end: number; intensity: number }
export interface PointLoad { x: number; force: number }

export function solveBeam(span: number, rigidity: number, patches: Patch[], points: PointLoad[]) {
  const total = patches.reduce((sum, p) => sum + p.intensity * (p.end - p.start), 0)
    + points.reduce((sum, p) => sum + p.force, 0)
  const right = (patches.reduce((sum, p) => sum + p.intensity * (p.end - p.start) * (p.start + p.end) / 2, 0)
    + points.reduce((sum, p) => sum + p.force * p.x, 0)) / span
  const left = total - right
  // Integración de M y condición de flecha nula en ambos extremos.
  const positive = (x: number) => Math.max(0, x)
  const integral = (x: number, order: 2 | 4) => {
    const divisor = order === 2 ? 2 : 24
    const pointDivisor = order === 2 ? 1 : 6
    return left * x ** (order - 1) / pointDivisor
      - patches.reduce((sum, p) => sum + p.intensity * (positive(x - p.start) ** order
        - positive(x - p.end) ** order) / divisor, 0)
      - points.reduce((sum, p) => sum + p.force * positive(x - p.x) ** (order - 1) / pointDivisor, 0)
  }
  const endIntegral = integral(span, 4)
  const candidates = Array.from({ length: 121 }, (_, i) => span * i / 120)
    .concat(points.map(p => p.x), patches.flatMap(p => [p.start, p.end]))
  const moment = Math.max(...candidates.map(x => Math.abs(integral(x, 2))))
  const deflection = Math.max(...candidates.map(x => Math.abs(integral(x, 4) - endIntegral * x / span) / rigidity))
  return { left, right, total, moment, deflection }
}

export type PieceKind = 'beam' | 'column'
export interface Piece { kind: PieceKind; floor: number; a: number; b: number; grade: Grade }
export const pieceKey = ({ kind, floor, a, b }: Piece) => `${kind}-${floor}-${a}-${b}`
export const pieceCost = (p: Piece) => p.kind === 'beam'
  ? (axes[p.b] - axes[p.a]) * beamProfiles[p.grade].price
  : floorHeight * columnProfiles[p.grade].price
export const buildingCost = (pieces: Piece[]) => fixedFloorCost + pieces.reduce((sum, p) => sum + pieceCost(p), 0)

export function createPiece(kind: PieceKind, grade: Grade, start: number, end: number, pieces: Piece[]) {
  const x = start % axes.length, y = end % axes.length
  const bottom = Math.floor(Math.min(start, end) / axes.length)
  const top = Math.floor(Math.max(start, end) / axes.length)
  const a = Math.min(x, y), b = Math.max(x, y)
  if (kind === 'beam' && (bottom === 0 || bottom !== top || a === b)) return { error: 'Une dos nodos distintos de la misma planta.' }
  if (kind === 'column' && (a !== b || top - bottom !== 1)) return { error: 'Une dos nodos del mismo eje en plantas consecutivas.' }
  if (kind === 'column' && bottom === 0 && !foundations.has(a)) return { error: 'En planta baja solo se puede cimentar en los ejes marcados.' }
  const piece: Piece = { kind, grade, floor: top, a, b }
  if (pieces.some(p => pieceKey(p) === pieceKey(piece) ||
    (kind === 'beam' && p.kind === kind && p.floor === top && a < p.b && b > p.a))) {
    return { error: 'Ya hay un elemento en esa posición.' }
  }
  return { piece }
}

export function evaluateBuilding(pieces: Piece[]) {
  const beams = []
  const columns = []
  const missing: Array<{ floor: number; a: number; b: number }> = []
  const unsupported = new Set<string>()
  const foundationsUsed = new Map<number, number>()
  let transferLoads: PointLoad[] = []
  for (let floor = stories; floor >= 1; floor--) {
    const floorBeams = pieces.filter(p => p.kind === 'beam' && p.floor === floor)
    const floorColumns = pieces.filter(p => p.kind === 'column' && p.floor === floor)
    const supports = new Set(floorColumns.map(p => p.a))
    const reactions = axes.map(() => 0)
    for (let i = 0; i < axes.length - 1; i++) {
      if (!floorBeams.some(p => p.a <= i && p.b > i)) missing.push({ floor, a: i, b: i + 1 })
    }
    for (const p of floorBeams) {
      const { a, b, grade } = p
      const key = pieceKey(p)
      if (!supports.has(a) || !supports.has(b)) unsupported.add(key)
      const profile = beamProfiles[grade]
      const start = axes[a], end = axes[b], span = end - start
      const base = slab.thickness * slab.unitWeight + slab.finishes + slab.occupancy
      const uniform = base * stripWidth + profile.area * steelWeight
      const patches = [{ start: 0, end: span, intensity: uniform }]
      const archive = floor === 3 ? [6, 12] : floor === 4 ? [12, 15] : null
      const archiveLength = archive ? Math.max(0, Math.min(end, archive[1]) - Math.max(start, archive[0])) : 0
      if (archiveLength && archive) {
        const archiveStart = Math.max(0, archive[0] - start)
        patches.push({ start: archiveStart, end: archiveStart + archiveLength,
          intensity: (slab.archive - slab.occupancy) * stripWidth })
      }
      const loads = transferLoads.filter(p => p.x > start && p.x < end && !supports.has(axes.indexOf(p.x)))
        .map(p => ({ x: p.x - start, force: p.force }))
      const result = solveBeam(span, modulus * profile.inertia, patches, loads)
      reactions[a] += result.left
      reactions[b] += result.right
      beams.push({ ...p, key, span, uniform, archiveLength, area: span * stripWidth,
        transferred: loads.reduce((sum, p) => sum + p.force, 0), ...result,
        momentRatio: result.moment / profile.moment, deflectionRatio: result.deflection / (span / 360) })
    }
    for (const p of floorColumns) {
      const i = p.a
      const key = pieceKey(p)
      const touchesBeam = floorBeams.some(b => b.a === i || b.b === i)
      if (!touchesBeam) unsupported.add(key)
      if (floor > 1 && !pieces.some(b => b.kind === 'beam' && b.floor === floor - 1 && b.a <= i && i <= b.b)) unsupported.add(key)
      const profile = columnProfiles[p.grade]
      const direct = transferLoads.find(p => p.x === axes[i])?.force ?? 0
      const force = reactions[i] + direct + floorHeight * profile.area * steelWeight
      if (floor === 1) foundationsUsed.set(i, force)
      columns.push({ ...p, key, i, force, ratio: force / profile.compression })
    }
    transferLoads = columns.filter(c => c.floor === floor).map(c => ({ x: axes[c.i], force: c.force }))
  }
  const foundationChecks = [...foundations].map(([axis, capacity]) => ({
    axis, capacity, force: foundationsUsed.get(axis) ?? 0,
  }))
  const complete = !missing.length && !unsupported.size
  const cost = buildingCost(pieces)
  const overloaded = complete ? beams.filter(b => Math.max(b.momentRatio, b.deflectionRatio) > 1).length +
    columns.filter(c => c.ratio > 1).length + foundationChecks.filter(f => f.force > f.capacity).length : 0
  const passed = complete && overloaded === 0 && cost <= buildingBudget
  return { beams, columns, foundationChecks, missing, unsupported, complete, overloaded, cost, passed,
    score: passed ? Math.round(600 + 400 * (1 - cost / buildingBudget)) : 0 }
}
