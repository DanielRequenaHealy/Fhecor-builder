import { budget, columns, deckNodeWeight, deckCost, deckProfile, displacementLimit, rows, profiles, spacing, truckLoad } from './config.ts'
import { createCableSolver } from './cables.ts'
import { length, type Force, type Member } from './engine.ts'

export type Steel = keyof typeof profiles
export interface Bar { a: number; b: number; steel: Steel }
export const points = Array.from({ length: columns * rows }, (_, i) => ({
  x: (i % columns) * spacing, y: Math.floor(i / columns) * spacing,
}))
export const anchorStart = points.length
points.push({ x: -2.25, y: 0 }, { x: (columns - 1) * spacing + 2.25, y: 0 })
export const isAnchor = (id: number) => id >= anchorStart
export const deck: Member[] = Array.from({ length: columns - 1 }, (_, a) => ({ a, b: a + 1, profile: deckProfile }))
export const barLength = ({ a, b }: Bar) => length(points[a], points[b])
export const barCost = (bar: Bar) => barLength(bar) * profiles[bar.steel].price
export const totalCost = (bars: Bar[]) => deckCost + bars.reduce((sum, bar) => sum + barCost(bar), 0)
export const potentialScore = (cost: number) => cost <= budget ? Math.round(600 + 400 * (1 - cost / budget)) : 0

export function addBar(bars: Bar[], bar: Bar): string | null {
  if (bar.a === bar.b) return 'Elige un segundo nodo distinto.'
  if (isAnchor(bar.a) || isAnchor(bar.b)) {
    if (bar.steel !== 'cable') return 'Los anclajes de terreno solo admiten tirantes.'
    const node = isAnchor(bar.a) ? bar.b : bar.a
    if (isAnchor(node) || points[node].y === 0) return 'Conecta el anclaje con un nodo elevado.'
  }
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
  nodes: number[]
  mechanisms: number[]
  criticalPosition: number | null
}

export function testBridge(bars: Bar[]): Trial {
  const members: Member[] = [...deck, ...bars.map(bar => ({
    ...bar, profile: profiles[bar.steel], tensionOnly: bar.steel === 'cable',
  }))]
  const used = [...new Set(members.flatMap(({ a, b }) => [a, b]))]
  const local = new Map(used.map((id, i) => [id, i]))
  const index = (id: number) => local.get(id)!
  const fixed = [2 * index(0), 2 * index(0) + 1, 2 * index(columns - 1) + 1]
  used.filter(isAnchor).forEach(id => fixed.push(2 * index(id), 2 * index(id) + 1))
  const solve = createCableSolver(used.map(id => points[id]), members.map(member => ({
    ...member, a: index(member.a), b: index(member.b),
  })), fixed)
  const cost = totalCost(bars)
  const forces: Force[] = members.map(() => ({ axial: 0, utilization: 0 }))
  const nodes = points.map(() => 0)
  for (let position = 1; position < columns - 1; position++) {
    const loads = Array<number>(used.length * 2).fill(0)
    for (let node = 1; node < columns - 1; node++) loads[2 * index(node) + 1] = -deckNodeWeight
    loads[2 * index(position) + 1] -= truckLoad
    const { result, mechanisms, unconverged } = solve(loads)
    if (!result) {
      const failure = unconverged && !mechanisms.length
        ? 'No se ha podido resolver el equilibrio de los tirantes para esta posición.'
        : 'Estructura inestable. Revisa los nudos marcados y el arriostramiento. Los tirantes flojos no aportan rigidez.'

      return { score: 0, cost, displacement: null, utilization: null, forces: [], nodes: [],
        failures: [failure], mechanisms: mechanisms.map(i => used[i]), criticalPosition: position }
    }
    used.forEach((id, i) => { nodes[id] = Math.max(nodes[id], Math.abs(result.displacements[2 * i + 1])) })
    result.forces.forEach((force, i) => {
      if (force.utilization > forces[i].utilization) forces[i] = force
    })
  }
  const displacement = Math.max(...nodes)
  const utilization = Math.max(...forces.map(force => force.utilization))
  const failures: string[] = []
  if (utilization > 1) failures.push('Hay elementos que superan su capacidad resistente.')
  if (displacement > displacementLimit) failures.push('La deformación vertical supera 0,12 m.')
  if (cost > budget) failures.push('Se ha superado el presupuesto.')
  return { score: failures.length ? 0 : potentialScore(cost), cost, displacement, utilization, forces, failures,
    nodes, mechanisms: [], criticalPosition: null }
}
