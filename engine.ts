import type { Profile } from './config.ts'

export interface Point { x: number; y: number }
export interface Member { a: number; b: number; profile: Profile; tensionOnly?: boolean }
export interface Force { axial: number; utilization: number }
export const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

export function createSolver(points: Point[], members: Member[], restrained: number[], mechanisms: number[] = []) {
  const size = points.length * 2
  const fixed = new Set(restrained)
  const free = Array.from({ length: size }, (_, i) => i).filter(i => !fixed.has(i))
  const matrix = Array.from({ length: size }, () => new Float64Array(size))
  const geometry = members.map(({ a, b, profile }) => {
    const span = length(points[a], points[b])
    const x = (points[b].x - points[a].x) / span
    const y = (points[b].y - points[a].y) / span
    const direction = [-x, -y, x, y]
    const dofs = [2 * a, 2 * a + 1, 2 * b, 2 * b + 1]
    const stiffness = profile.modulus * profile.area / span
    dofs.forEach((row, i) => dofs.forEach((col, j) => {
      matrix[row][col] += stiffness * direction[i] * direction[j]
    }))
    return { span, direction, dofs, stiffness, profile }
  })

  // Factorización de Cholesky de la matriz reducida, común a todos los casos.
  const lower = free.map(() => new Float64Array(free.length))
  const tolerance = Math.max(0, ...free.map(i => matrix[i][i])) * 1e-10
  const pivots: number[] = []
  for (let i = 0; i < free.length; i++) {
    for (let j = 0; j <= i; j++) {
      let value = matrix[free[i]][free[j]]
      for (let k = 0; k < j; k++) value -= lower[i][k] * lower[j][k]
      if (i === j && value <= tolerance) pivots.push(i)
      else if (i === j) lower[i][j] = Math.sqrt(value)
      else if (lower[j][j]) lower[i][j] = value / lower[j][j]
    }
  }

  if (pivots.length) {
    // Retropropagar cada grado libre singular para localizar los nudos del mecanismo.
    const affected = new Set<number>()
    for (const pivot of pivots) {
      const mode = new Float64Array(free.length)
      mode[pivot] = 1
      for (let i = pivot - 1; i >= 0; i--) {
        if (!lower[i][i]) continue
        for (let j = i + 1; j <= pivot; j++) mode[i] -= lower[j][i] * mode[j]
        mode[i] /= lower[i][i]
      }
      const peak = Math.max(...mode.map(Math.abs))
      mode.forEach((value, i) => { if (Math.abs(value) > peak * 0.05) affected.add(Math.floor(free[i] / 2)) })
    }
    mechanisms.push(...affected)
    return null
  }

  return (loads: number[]) => {
    const intermediate = new Float64Array(free.length)
    const solution = new Float64Array(free.length)
    const displacements = Array<number>(size).fill(0)
    for (let i = 0; i < free.length; i++) {
      let value = loads[free[i]] ?? 0
      for (let j = 0; j < i; j++) value -= lower[i][j] * intermediate[j]
      intermediate[i] = value / lower[i][i]
    }
    for (let i = free.length - 1; i >= 0; i--) {
      let value = intermediate[i]
      for (let j = i + 1; j < free.length; j++) value -= lower[j][i] * solution[j]
      solution[i] = value / lower[i][i]
      displacements[free[i]] = solution[i]
    }
    const forces = geometry.map(({ span, direction, dofs, stiffness, profile }) => {
      const axial = stiffness * dofs.reduce((sum, dof, i) => sum + direction[i] * displacements[dof], 0)
      const compression = profile.compression * Math.min(1, (2.1 / span) ** 2)
      return { axial, utilization: Math.abs(axial) / (axial >= 0 ? profile.tension : compression) }
    })
    return { displacements, forces }
  }
}
