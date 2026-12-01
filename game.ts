import { budget, columns, deckCost, deckProfile, displacementLimit, rows, profiles, spacing, truckLoad } from './config.ts'
import { createSolver, length, type Force, type Member } from './engine.ts'

export type Steel = keyof typeof profiles
export interface Bar { a: number; b: number; steel: Steel }
export const points = Array.from({ length: columns * rows }, (_, i) => ({
  x: (i % columns) * spacing, y: Math.floor(i / columns) * spacing,
}))
export const deck: Member[] = Array.from({ length: columns - 1 }, (_, a) => ({ a, b: a + 1, profile: deckProfile }))
export const barLength = ({ a, b }: Bar) => length(points[a], points[b])
export const barCost = (bar: Bar) => barLength(bar) * profiles[bar.steel].price
export const totalCost = (bars: Bar[]) => deckCost + bars.reduce((sum, bar) => sum + barCost(bar), 0)
export const potentialScore = (cost: number) => cost <= budget ? Math.round(600 + 400 * (1 - cost / budget)) : 0

export function addBar(bars: Bar[], bar: Bar): string | null {
  if (bar.a === bar.b) return 'Elige un segundo nodo distinto.'
  if ([...deck, ...bars].some(({ a, b }) => (a === bar.a && b === bar.b) || (a === bar.b && b === bar.a))) {
    return 'Ya existe una barra entre esos nodos.'
  }
  if (totalCost([...bars, bar]) > budget) return 'Esta barra supera el presupuesto disponible.'
  bars.push(bar)
  return null
}

export interface Trial {
  score: number
  cost: number
  displacement: number | null
  utilization: number | null
  forces: Force[]
  failures: string[]
}

export function testBridge(bars: Bar[]): Trial {
  const members = [...deck, ...bars.map(bar => ({ ...bar, profile: profiles[bar.steel] }))]
  const used = [...new Set(members.flatMap(({ a, b }) => [a, b]))]
  const local = new Map(used.map((id, i) => [id, i]))
  const index = (id: number) => local.get(id)!
  const solve = createSolver(used.map(id => points[id]), members.map(member => ({
    ...member, a: index(member.a), b: index(member.b),
  })), [2 * index(0), 2 * index(0) + 1, 2 * index(columns - 1) + 1])
  const cost = totalCost(bars)
  if (!solve) return {
    score: 0, cost, displacement: null, utilization: null, forces: [],
    failures: ['Estructura inestable. Hay un mecanismo o una parte sin arriostrar.'],
  }
  const forces: Force[] = members.map(() => ({ axial: 0, utilization: 0 }))
  let displacement = 0
  for (let position = 1; position < columns - 1; position++) {
    const loads = Array<number>(used.length * 2).fill(0)
    loads[2 * index(position) + 1] = -truckLoad
    const result = solve(loads)
    result.displacements.forEach((value, i) => {
      if (i % 2 === 1) displacement = Math.max(displacement, Math.abs(value))
    })
    result.forces.forEach((force, i) => {
      if (force.utilization > forces[i].utilization) forces[i] = force
    })
  }
  const utilization = Math.max(...forces.map(force => force.utilization))
  const failures: string[] = []
  if (utilization > 1) failures.push('Hay barras que superan su capacidad resistente.')
  if (displacement > displacementLimit) failures.push('La deformación vertical supera 0,12 m.')
  if (cost > budget) failures.push('Se ha superado el presupuesto.')
  return { score: failures.length ? 0 : potentialScore(cost), cost, displacement, utilization, forces, failures }
}
