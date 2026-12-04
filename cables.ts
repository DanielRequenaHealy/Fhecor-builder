import { createSolver, length, type Member } from './engine.ts'
import type { Point } from './engine.ts'

export function createCableSolver(points: Point[], members: Member[], fixed: number[]) {
  const size = points.length * 2
  const fixedDofs = new Set(fixed)
  const geometry = members.map(({ a, b, profile }) => {
    const span = length(points[a], points[b])
    const x = (points[b].x - points[a].x) / span
    const y = (points[b].y - points[a].y) / span
    return { dofs: [2 * a, 2 * a + 1, 2 * b, 2 * b + 1], direction: [-x, -y, x, y],
      stiffness: profile.modulus * profile.area / span, span }
  })
  const mechanisms: number[] = []
  const full = createSolver(points, members, fixed, mechanisms)

  return (loads: number[]) => {
    if (!full) return { result: null, mechanisms }
    if (!members.some(member => member.tensionOnly)) return { result: full(loads), mechanisms: [] }
    let displacement = full(loads).displacements
    const evaluate = (u: number[]) => {
      const residual = Array.from({ length: size }, (_, i) => loads[i] ?? 0)
      let energy = -u.reduce((sum, value, i) => sum + value * residual[i], 0)
      const active: Member[] = []
      const forces = members.map((member, i) => {
        const { dofs, direction, stiffness, span } = geometry[i]
        const extension = dofs.reduce((sum, dof, j) => sum + direction[j] * u[dof], 0)
        const axial = stiffness * (member.tensionOnly ? Math.max(0, extension) : extension)
        if (!member.tensionOnly || axial > 1e-8) active.push(member)
        energy += 0.5 * axial * extension
        dofs.forEach((dof, j) => { residual[dof] -= axial * direction[j] })
        const capacity = axial >= 0 ? member.profile.tension
          : member.profile.compression * Math.min(1, (2.1 / span) ** 2)
        return { axial, utilization: Math.abs(axial) / capacity }
      })
      fixedDofs.forEach(dof => { residual[dof] = 0 })
      return { energy, residual, forces, active }
    }
    let state = evaluate(displacement)
    // Newton con búsqueda lineal sobre la energía. La rigidez bilateral
    // proporciona una dirección de descenso cuando los cables flojos dejan un mecanismo.
    for (let iteration = 0; iteration < 80; iteration++) {
      const loose: number[] = []
      const tangent = createSolver(points, state.active, fixed, loose)
      if (Math.max(...state.residual.map(Math.abs)) < 1e-7) {
        return tangent ? { result: { displacements: displacement, forces: state.forces }, mechanisms: [] }
          : { result: null, mechanisms: loose }
      }
      const step = (tangent ?? full)(state.residual).displacements
      const slope = step.reduce((sum, value, i) => sum + value * state.residual[i], 0)
      let advanced = false
      for (let fraction = 1; fraction >= 2 ** -24; fraction /= 2) {
        const candidate = displacement.map((value, i) => value + fraction * step[i])
        const next = evaluate(candidate)
        if (next.energy > state.energy - 1e-4 * fraction * slope) continue
        displacement = candidate
        state = next
        advanced = true
        break
      }
      if (!advanced) break
    }
    const loose: number[] = []
    createSolver(points, state.active, fixed, loose)
    return { result: null, mechanisms: loose, unconverged: true }
  }
}
