export type Grade = 'light' | 'heavy'
export type Floor = 0 | 1
export const axes = [0, 3, 6, 9, 12]
export const floorHeight = 3
export const stripWidth = 3
export const buildingBudget = 17000
export const fixedFloorCost = 4200
export const slab = { thickness: 0.2, unitWeight: 25, finishes: 1.5, occupancy: 2, archive: 8 }
export const beamProfiles = {
  light: { area: 0.007, inertia: 0.00015, moment: 230, price: 210 },
  heavy: { area: 0.014, inertia: 0.00045, moment: 540, price: 360 },
}
export const columnProfiles = {
  light: { area: 0.005, compression: 280, price: 150 },
  heavy: { area: 0.009, compression: 650, price: 260 },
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

export interface BuildingDesign {
  columns: [Array<Grade | null>, Array<Grade | null>]
  beams: Record<string, Grade>
}
export function initialBuilding(): BuildingDesign {
  return { columns: [['light', 'light', null, 'light', 'light'], Array<Grade>(5).fill('light')], beams: {} }
}
export const beamKey = (floor: Floor, a: number, b: number) => `${floor}-${a}-${b}`

export function evaluateBuilding(design: BuildingDesign) {
  const beams = []
  const columns = []
  const transferLoads: PointLoad[] = []
  let cost = fixedFloorCost
  for (const floor of [1, 0] as const) {
    const supports = axes.flatMap((_, i) => design.columns[floor][i] ? [i] : [])
    const reactions = axes.map(() => 0)
    for (let i = 1; i < supports.length; i++) {
      const a = supports[i - 1], b = supports[i]
      const key = beamKey(floor, a, b)
      const grade = design.beams[key] ?? 'light'
      const profile = beamProfiles[grade]
      const start = axes[a], end = axes[b], span = end - start
      const base = slab.thickness * slab.unitWeight + slab.finishes + slab.occupancy
      const uniform = base * stripWidth + profile.area * steelWeight
      const patches = [{ start: 0, end: span, intensity: uniform }]
      const archiveLength = floor === 1 ? Math.max(0, Math.min(end, 9) - Math.max(start, 6)) : 0
      if (archiveLength) {
        const archiveStart = Math.max(0, 6 - start)
        patches.push({ start: archiveStart, end: archiveStart + archiveLength,
          intensity: (slab.archive - slab.occupancy) * stripWidth })
      }
      const loads = floor === 0 ? transferLoads.filter(p => p.x > start && p.x < end)
        .map(p => ({ x: p.x - start, force: p.force })) : []
      const result = solveBeam(span, modulus * profile.inertia, patches, loads)
      reactions[a] += result.left
      reactions[b] += result.right
      cost += span * profile.price
      beams.push({ key, floor, a, b, grade, span, uniform, archiveLength, area: span * stripWidth,
        transferred: loads.reduce((sum, p) => sum + p.force, 0), ...result,
        momentRatio: result.moment / profile.moment, deflectionRatio: result.deflection / (span / 360) })
    }
    for (const i of supports) {
      const grade = design.columns[floor][i]!
      const profile = columnProfiles[grade]
      const direct = floor === 0 ? transferLoads.find(p => p.x === axes[i])?.force ?? 0 : 0
      const force = reactions[i] + direct + floorHeight * profile.area * steelWeight
      cost += floorHeight * profile.price
      columns.push({ floor, i, grade, force, ratio: force / profile.compression })
      if (floor === 1) transferLoads.push({ x: axes[i], force })
    }
  }
  const failures = beams.filter(beam => Math.max(beam.momentRatio, beam.deflectionRatio) > 1).length
    + columns.filter(column => column.ratio > 1).length
  const passed = failures === 0 && cost <= buildingBudget
  return { beams, columns, cost, failures, passed,
    score: passed ? Math.round(600 + 400 * (1 - cost / buildingBudget)) : 0 }
}

