import { createCableSolver } from './cables.ts'
import { length, type Force } from './engine.ts'
import type { Profile } from './config.ts'

export const bays = 6
export const rowSize = bays + 1
export const span = 24
export const clearance = 8
export const deflectionLimit = 0.12
export const industrialBudget = 22000
export const industrialProfiles = {
  light: { name: 'Perfil ligero', area: 0.0025, modulus: 200e6, tension: 220, compression: 360, price: 105 },
  heavy: { name: 'Perfil reforzado', area: 0.006, modulus: 200e6, tension: 540, compression: 1100, price: 220 },
  cable: { name: 'Tirante', area: 0.002, modulus: 160e6, tension: 250, compression: 0, price: 120 },
} satisfies Record<string, Profile>
export type IndustrialGrade = keyof typeof industrialProfiles
export interface RoofBar { a: number; b: number; grade: IndustrialGrade }
export const roofNodes = Array.from({ length: rowSize * 3 }, (_, i) => ({
  x: (i % rowSize) * span / bays, y: Math.floor(i / rowSize) * 2,
}))

// Acciones ficticias concentradas en los cinco nudos interiores de la línea inferior.
export const roofCases = [
  { name: 'Cubierta', distributed: -12, suspended: 0 },
  { name: 'Equipo suspendido', distributed: -12, suspended: -25 },
  { name: 'Succión de viento', distributed: 10, suspended: 0 },
]
export const suspendedNode = 2
export const roofBarCost = (bar: RoofBar) => length(roofNodes[bar.a], roofNodes[bar.b]) * industrialProfiles[bar.grade].price
export const roofCost = (bars: RoofBar[]) => bars.reduce((sum, bar) => sum + roofBarCost(bar), 0)

export function testRoof(bars: RoofBar[]) {
  const used = [...new Set([0, ...bars.flatMap(({ a, b }) => [a, b]), bays])]
  const missing = Array.from({ length: bays - 1 }, (_, i) => i + 1).filter(id => !used.includes(id))
  const cost = roofCost(bars)
  const failure = (reason: string, marked: number[] = missing) => ({
    reason, marked, cost, score: 0, deflection: null, forces: [] as Array<Force & { caseName: string }>,
  })
  if (missing.length) return failure('Conecta todos los nudos de carga de la línea inferior.')
  const index = (id: number) => used.indexOf(id)
  const members = bars.map(({ a, b, grade }) => ({
    a: index(a), b: index(b), profile: industrialProfiles[grade], tensionOnly: grade === 'cable',
  }))
  const solve = createCableSolver(used.map(id => roofNodes[id]), members, [0, 1, 2 * index(bays) + 1])
  const weights = used.map(() => 0)
  members.forEach(member => {
    const weight = member.profile.area * 78.5 * length(roofNodes[used[member.a]], roofNodes[used[member.b]])
    weights[member.a] += weight / 2
    weights[member.b] += weight / 2
  })
  const forces = members.map(() => ({ utilization: 0, axial: 0, caseName: roofCases[0].name }))
  let deflection = 0
  const overDeflection = new Set<number>()
  for (const loadCase of roofCases) {
    const loads = used.flatMap((id, i) => [0, -weights[i] + (id > 0 && id < bays ? loadCase.distributed : 0)
      + (id === suspendedNode ? loadCase.suspended : 0)])
    const { result, mechanisms } = solve(loads)
    if (!result) return failure(`No hay equilibrio estable en el caso «${loadCase.name}».`, mechanisms.map(i => used[i]))
    used.forEach((id, i) => {
      const vertical = Math.abs(result.displacements[2 * i + 1])
      deflection = Math.max(deflection, vertical)
      if (vertical > deflectionLimit) overDeflection.add(id)
    })
    result.forces.forEach((force, i) => {
      if (force.utilization > forces[i].utilization) forces[i] = { ...force, caseName: loadCase.name }
    })
  }
  const reasons = [
    ...(forces.some(force => force.utilization > 1) ? ['Hay perfiles por encima de su capacidad.'] : []),
    ...(overDeflection.size ? ['Se supera la flecha vertical admisible.'] : []),
    ...(cost > industrialBudget ? ['Se supera el presupuesto.'] : []),
  ]
  return { reason: reasons.join(' '), marked: [...overDeflection], cost, deflection, forces,
    score: reasons.length ? 0 : Math.round(600 + 400 * (1 - cost / industrialBudget)) }
}
