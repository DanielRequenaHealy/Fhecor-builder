import { testRoof } from './industrial.ts'
import { createPiece, evaluateBuilding, pieceKey, solveBeam } from './building.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { budget, deckCost, displacementLimit, profiles } from './config.ts'
import { createCableSolver } from './cables.ts'
import { createSolver } from './engine.ts'
import { anchorStart, addBar, barCost, potentialScore, testBridge, totalCost } from './game.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)

test('Una barra axial reproduce F y FL/EA en tracción y compresión', () => {
  const profile = profiles.light
  const solve = createSolver([{ x: 0, y: 0 }, { x: 3, y: 0 }], [{ a: 0, b: 1, profile }], [0, 1, 3])
  for (const load of [-30, 30]) {
    const { displacements, forces } = solve([0, 0, load, 0])
    near(displacements[2], 3 * load / (profile.modulus * profile.area))
    near(forces[0].axial, load)
    near(forces[0].utilization, 30 / (load > 0 ? profile.tension : profile.compression * (2.1 / 3) ** 2))
  }
})

test('Un triángulo simétrico a 45° reproduce los axiles por equilibrio', () => {
  const profile = profiles.light
  const solve = createSolver([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }],
    [{ a: 0, b: 1, profile }, { a: 0, b: 2, profile }, { a: 1, b: 2, profile }], [0, 1, 3])
  const result = solve([0, 0, 0, 0, 0, -20])
  near(result.forces[0].axial, 10)
  near(result.forces[1].axial, -10 * Math.SQRT2)
  near(result.forces[2].axial, -10 * Math.SQRT2)
  near(result.displacements[5], -(20 * Math.SQRT2 + 10) / (profile.modulus * profile.area))
})

test('El tablero sin arriostrar y un nodo colgante son inestables', () => {
  assert.match(testBridge([]).failures[0], /inestable/)
  assert.match(testBridge([{ a: 4, b: 13, steel: 'light' }]).failures[0], /inestable/)
  assert.equal(testBridge([]).score, 0)
})

const truss = () => {
  const bars = [{ a: 0, b: 10, steel: 'light' }, { a: 8, b: 16, steel: 'light' }]
  for (let i = 1; i <= 7; i++) {
    bars.push({ a: i, b: i + 9, steel: 'light' })
    if (i < 7) {
      bars.push({ a: i + 9, b: i + 10, steel: 'heavy' })
      bars.push(i < 4 ? { a: i + 9, b: i + 1, steel: 'light' } : { a: i, b: i + 10, steel: 'light' })
    }
  }
  return bars
}

test('Una celosía mixta supera los siete casos y una versión ligera falla por resistencia', () => {
  const bars = truss()
  const passing = testBridge(bars)
  assert.deepEqual(passing.failures, [])
  assert.equal(passing.score, potentialScore(totalCost(bars)))
  assert.ok(passing.displacement > 0 && passing.displacement < displacementLimit)
  const failing = testBridge(bars.map(bar => ({ ...bar, steel: 'light' })))
  assert.equal(failing.score, 0)
  assert.ok(failing.utilization > 1)
  assert.match(failing.failures.join(' '), /capacidad resistente/)
})

test('Costes, puntuación, duplicados, longitud cero y límite de presupuesto', () => {
  const bars = []
  const bar = { a: 0, b: 9, steel: 'light' }
  assert.equal(addBar(bars, bar), null)
  near(barCost(bar), 1.5 * profiles.light.price)
  near(totalCost(bars), deckCost + barCost(bar))
  assert.ok(potentialScore(deckCost) > potentialScore(totalCost(bars)))
  assert.equal(potentialScore(budget), 600)
  assert.equal(potentialScore(budget + 1), 0)
  assert.match(addBar(bars, { ...bar, a: 9, b: 0 }), /Ya existe/)
  assert.match(addBar(bars, { ...bar, b: 0 }), /distinto/)
  assert.match(addBar(bars, { ...bar, b: 1 }), /Ya existe/)
  let rejected = 0
  for (let a = 0; a < 9; a++) {
    for (let b = 27; b < 36; b++) {
      if (addBar(bars, { a, b, steel: 'heavy' })) rejected++
    }
  }
  assert.ok(rejected > 0)
  assert.ok(totalCost(bars) <= budget)
})

test('Un tirante trabaja a tracción y queda flojo bajo compresión', () => {
  const points = [{ x: 0, y: 0 }, { x: 2, y: 0 }]
  const cable = { a: 0, b: 1, profile: profiles.cable, tensionOnly: true }
  const bar = { a: 0, b: 1, profile: profiles.light }
  const solve = createCableSolver(points, [bar, cable], [0, 1, 3])
  const loaded = solve([0, 0, 20, 0]).result
  near(loaded.forces[0].axial + loaded.forces[1].axial, 20)
  assert.ok(loaded.forces[1].axial > 0)
  const unloaded = solve([0, 0, -20, 0]).result
  near(unloaded.forces[0].axial, -20)
  near(unloaded.forces[1].axial, 0)
  const cableOnly = createCableSolver(points, [cable], [0, 1, 3])
  assert.equal(cableOnly([0, 0, -20, 0]).result, null)
})

test('Un puente atirantado con dos anclajes supera el reto; sin un anclaje es inestable', () => {
  const bars = [
    { a: 0, b: 9, steel: 'heavy' }, { a: 8, b: 17, steel: 'heavy' },
    { a: anchorStart, b: 9, steel: 'cable' }, { a: anchorStart + 1, b: 17, steel: 'cable' },
    ...Array.from({ length: 7 }, (_, i) => ({ a: i + 1, b: i < 4 ? 9 : 17, steel: 'cable' })),
  ]
  const construction = []
  bars.forEach(bar => assert.equal(addBar(construction, bar), null))
  assert.match(addBar(construction, { a: anchorStart, b: 10, steel: 'light' }), /solo admiten tirantes/)
  const passing = testBridge(construction)
  assert.deepEqual(passing.failures, [])
  assert.equal(passing.score, 708)
  assert.ok(passing.forces[10].axial > 0 && passing.forces[11].axial > 0)
  const failing = testBridge(construction.filter(bar => bar.a !== anchorStart))
  assert.equal(failing.score, 0)
  assert.ok(failing.mechanisms.length > 0)
  assert.equal(failing.criticalPosition, 1)
})

test('Una viga biapoyada reproduce la solución teórica de carga repartida y puntual', () => {
  const span = 6, q = 10, p = 30, ei = 30000
  const result = solveBeam(span, ei, [{ start: 0, end: span, intensity: q }], [{ x: span / 2, force: p }])
  near(result.left, (q * span + p) / 2)
  near(result.right, result.left)
  near(result.moment, q * span ** 2 / 8 + p * span / 4)
  near(result.deflection, 5 * q * span ** 4 / (384 * ei) + p * span ** 3 / (48 * ei))
})

function buildingFixture(transfer) {
  const heavy = new Set([
    'column-1-0-0', 'column-1-2-2', 'column-1-4-4', 'column-1-6-6',
    'column-2-2-2', 'column-2-4-4', 'column-3-4-4', 'beam-4-4-6',
    ...(transfer ? ['beam-1-2-4', 'column-2-3-3'] : ['column-3-2-2', 'beam-3-2-4']),
  ])
  return [1, 2, 3, 4].flatMap(floor => {
    const axes = transfer && floor > 1 ? [0, 2, 3, 4, 6] : [0, 2, 4, 6]
    return axes.flatMap((a, i) => [
      { kind: 'column', floor, a, b: a, grade: 'light' },
      ...(i ? [{ kind: 'beam', floor, a: axes[i - 1], b: a, grade: 'light' }] : []),
    ]).map(piece => ({ ...piece, grade: heavy.has(pieceKey(piece)) ? 'heavy' : 'light' }))
  })
}

test('El edificio vacío falla y las piezas deben respetar la geometría y cimentaciones', () => {
  const empty = evaluateBuilding([])
  assert.equal(empty.passed, false)
  assert.equal(empty.missing.length, 24)
  assert.match(createPiece('column', 'light', 3, 10, []).error, /cimentar/)
  assert.match(createPiece('beam', 'light', 7, 14, []).error, /misma planta/)
  const { piece } = createPiece('beam', 'light', 7, 9, [])
  assert.match(createPiece('beam', 'light', 8, 10, [piece]).error, /Ya hay/)
  assert.equal(evaluateBuilding([piece]).unsupported.size, 1)
})

test('Cuatro plantas admiten un diseño alineado y otro con transferencia', () => {
  const aligned = evaluateBuilding(buildingFixture(false))
  const transfer = evaluateBuilding(buildingFixture(true))
  assert.equal(aligned.passed, true)
  assert.equal(transfer.passed, true)
  assert.ok(aligned.score > transfer.score)
  const beam = transfer.beams.find(b => b.key === 'beam-1-2-4')
  const column = transfer.columns.find(c => c.key === 'column-2-3-3')
  near(beam.transferred, column.force)
  near(transfer.foundationChecks.reduce((sum, f) => sum + f.force, 0),
    transfer.beams.reduce((sum, b) => sum + b.uniform * b.span + b.archiveLength * 18, 0) +
    transfer.columns.reduce((sum, c) => sum + 3 * (c.grade === 'heavy' ? 0.009 : 0.005) * 78.5, 0))
  const weaker = buildingFixture(true).map(p => pieceKey(p) === beam.key ? { ...p, grade: 'light' } : p)
  assert.equal(evaluateBuilding(weaker).passed, false)
})

test('La cubierta exige conectar los nudos de carga y resiste con perfiles adecuados', () => {
  const empty = testRoof([])
  assert.deepEqual(empty.marked, [1, 2, 3, 4, 5])
  const bars = [{ a: 0, b: 8, grade: 'heavy' }, { a: 6, b: 12, grade: 'heavy' }]
  for (let i = 0; i < 6; i++) bars.push({ a: i, b: i + 1, grade: 'heavy' })
  for (let i = 1; i < 6; i++) {
    bars.push({ a: i, b: i + 7, grade: 'heavy' })
    if (i < 5) bars.push({ a: i + 7, b: i + 8, grade: 'heavy' },
      { a: i < 3 ? i + 7 : i, b: i < 3 ? i + 1 : i + 8, grade: 'heavy' })
  }
  const passing = testRoof(bars)
  assert.equal(passing.reason, '')
  assert.ok(passing.score > 0)
  assert.ok(passing.forces.some(force => force.caseName === 'Equipo suspendido'))
  assert.ok(passing.forces.some(force => force.caseName === 'Succión de viento'))
  const failing = testRoof(bars.map(bar => ({ ...bar, grade: 'light' })))
  assert.match(failing.reason, /por encima de su capacidad/)
})
