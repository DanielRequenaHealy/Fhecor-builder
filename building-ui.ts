import { criticalChart } from './critical-chart.ts'
import { axes, beamProfiles, buildingBudget, columnProfiles, createPiece, evaluateBuilding, fixedFloorCost, pieceKey, slab, stories, stripWidth,
  type Grade, type Piece, type PieceKind } from './building.ts'

const format = (n: number, digits = 0) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(n)
const metric = (label: string, value: string) => `<div><span>${label}</span><strong>${value}</strong></div>`
const utilization = (ratio: number) => ratio > 1 ? ' over' : ratio >= 0.9 ? ' almost' : ratio >= 0.75 ? ' high' : ' low'
const x = (i: number) => 105 + i * (550 / (axes.length - 1))
const y = (floor: number) => 338 - floor * 64
const pieceNames = { beam: 'Viga', column: 'Pilar' }
const gradeNames = { light: 'Ligero', heavy: 'Reforzado' }

export function mountBuilding(root: HTMLElement) {
  let pieces: Piece[] = []
  let tool: PieceKind | 'inspect' = 'column'
  let grade: Grade = 'light'
  let start: number | null = null
  let selected = ''
  let tested = false
  let message = ''

  const render = () => {
    const result = evaluateBuilding(pieces)
    const beam = result.beams.find(item => item.key === selected)
    const column = result.columns.find(item => item.key === selected)
    const footing = result.foundationChecks.find(item => `f-${item.axis}` === selected)
    const details = beam ? [
      `Planta ${beam.floor} · luz ${beam.span} m · área tributaria ${format(beam.area)} m²`,
      `Carga base ${format(beam.uniform, 2)} kN/m${beam.archiveLength ? ` · archivo +${(slab.archive - slab.occupancy) * stripWidth} kN/m en ${beam.archiveLength} m` : ''}`,
      ...(beam.transferred ? [`Carga de pilares superiores ${format(beam.transferred, 1)} kN`] : []),
      `Reacciones izq./der. ${format(beam.left, 1)} / ${format(beam.right, 1)} kN`,
      `Momento ${format(beam.moment, 1)} / ${beamProfiles[beam.grade].moment} kN·m`,
      `Flecha ${format(beam.deflection * 1000, 1)} / ${format(beam.span / 360 * 1000, 1)} mm`,
    ] : column ? [
      `Planta ${column.floor} · eje ${axes[column.i]} m`,
      `Axil ${format(column.force, 1)} / ${columnProfiles[column.grade].compression} kN`,
    ] : footing ? [`Eje ${axes[footing.axis]} m · reacción ${format(footing.force, 1)} / ${footing.capacity} kN`] : []
    const style = (p: Piece, key: string, ratio: number) =>
      `building-piece${p.grade === 'heavy' ? ' heavy-piece' : ''}${tested && result.unsupported.has(key) ? ' over' : ''}${tested && result.complete ? utilization(ratio) : ''}${selected === key ? ' chosen' : ''}`
    const instruction = tool === 'inspect' ? 'Selecciona una pieza o una cimentación.'
      : start !== null ? 'Selecciona el nodo de destino.'
      : tool === 'beam' ? 'Une dos nodos de la misma planta. Coloca un pilar bajo cada extremo.'
      : 'Une dos nodos del mismo eje en plantas consecutivas.'

    root.innerHTML = `
      <h1>Construye un edificio de cuatro plantas</h1>
      <div class="metrics">
        ${metric('Presupuesto', format(buildingBudget) + ' cr')}
        ${metric('Coste actual', format(result.cost) + ' cr')}
        ${metric('Disponible', format(buildingBudget - result.cost) + ' cr')}
        ${metric('Forjados previstos', format(fixedFloorCost) + ' cr')}
      </div>
      <div class="layout">
        <section class="scene">
          <div class="scene-heading"><h2>Alzado estructural</h2><span>Franja tributaria de ${stripWidth} m</span></div>
          <svg class="building-drawing${tool === 'inspect' ? ' inspecting' : ''}" viewBox="0 0 760 395" aria-label="Alzado de cuatro plantas">
            <rect width="760" height="395" fill="#eaf3fa"/>
            <rect x="${x(0)}" y="${y(stories)}" width="550" height="256" fill="#fff"/>
            <rect x="${x(2)}" y="${y(1)}" width="${x(4) - x(2)}" height="64" fill="#e1effa"/>
            <rect x="${x(2)}" y="${y(3)}" width="${x(4) - x(2)}" height="64" fill="#fbe7b8"/>
            <rect x="${x(4)}" y="${y(4)}" width="${x(5) - x(4)}" height="64" fill="#fbe7b8"/>
            <path d="M75 340h610v22H75z" fill="#c6d3db"/>
            <text x="380" y="320" text-anchor="middle" class="building-label">Sala diáfana · 6 m</text>
            <text x="380" y="188" text-anchor="middle" class="building-label small-label">Archivo · 8 kN/m²</text>
            <text x="${(x(4) + x(5)) / 2}" y="119" text-anchor="middle" class="building-label small-label">Archivo · 8 kN/m²</text>
            ${axes.map((axis, i) => `<path d="M${x(i)} 74V340" class="building-axis"/><text x="${x(i)}" y="383" text-anchor="middle" class="building-label small-label">${axis} m</text>`).join('')}
            ${Array.from({ length: stories }, (_, i) => `<path d="M${x(0)} ${y(i + 1)}H${x(6)}" class="building-axis"/><text x="71" y="${y(i + 1) + 4}" text-anchor="end" class="building-label small-label">P${i + 1}</text>`).join('')}
            ${result.foundationChecks.map(f => `<g data-piece="f-${f.axis}" class="building-footing${selected === `f-${f.axis}` ? ' chosen' : ''}${tested && result.complete ? utilization(f.force / f.capacity) : ''}">
              <rect x="${x(f.axis) - 13}" y="342" width="26" height="8" rx="2"/><text x="${x(f.axis)}" y="367" text-anchor="middle" class="building-label small-label">${f.capacity} kN</text>
              <title>Cimentación en el eje ${axes[f.axis]} m · ${f.capacity} kN</title></g>`).join('')}
            ${tested ? result.missing.map(p => `<path d="M${x(p.a) + 9} ${y(p.floor)}H${x(p.b) - 9}" class="building-gap"/>`).join('') : ''}
            ${result.columns.map(c => `<line x1="${x(c.a)}" x2="${x(c.a)}" y1="${y(c.floor - 1)}" y2="${y(c.floor)}"
              class="${style(c, c.key, c.ratio)}" data-piece="${c.key}"><title>Pilar de planta ${c.floor}</title></line>`).join('')}
            ${result.beams.map(b => `<line x1="${x(b.a)}" x2="${x(b.b)}" y1="${y(b.floor)}" y2="${y(b.floor)}"
              class="${style(b, b.key, Math.max(b.momentRatio, b.deflectionRatio))}" data-piece="${b.key}"><title>Viga de planta ${b.floor} · ${b.span} m</title></line>`).join('')}
            ${tool !== 'inspect' ? Array.from({ length: stories + 1 }, (_, floor) => axes.map((axis, i) => {
              if (floor === 0 && (tool === 'beam' || !result.foundationChecks.some(f => f.axis === i))) return ''
              const id = floor * axes.length + i
              return `<circle class="node${start === id ? ' active' : ''}" cx="${x(i)}" cy="${y(floor)}" r="6" data-building-node="${id}">
                <title>Eje ${axis} m · planta ${floor}</title></circle>`
            }).join('')).join('') : ''}
          </svg>
          <p class="building-note" role="status">${message || instruction}</p>
        </section>
        <aside class="tools">
          <h2>Construcción</h2>
          <div class="modes">
            ${(['column', 'beam', 'inspect'] as const).map(item => `<button data-building-tool="${item}" aria-pressed="${tool === item}">${item === 'inspect' ? 'Consultar' : pieceNames[item]}</button>`).join('')}
          </div>
          ${tool !== 'inspect' ? `<div class="modes">${(['light', 'heavy'] as const).map(g => `<button data-building-grade="${g}" aria-pressed="${grade === g}">${gradeNames[g]}<br>${(tool === 'beam' ? beamProfiles : columnProfiles)[g].price} cr/m</button>`).join('')}</div>` : ''}
          ${details.length ? `<h2 class="inspection-heading">${beam ? 'Viga' : column ? 'Pilar' : 'Cimentación'}</h2>
            <div class="building-properties">${details.map(item => `<p>${item}</p>`).join('')}
            ${!result.complete ? '<p>Valores provisionales hasta cerrar el camino de cargas.</p>' : ''}
            ${result.unsupported.has(selected) ? '<p>Falta un apoyo o una unión al tramo de forjado.</p>' : ''}</div>
            ${beam || column ? `<div class="modes"><button data-building-action="upgrade">Cambiar a ${gradeNames[(beam ?? column)!.grade === 'light' ? 'heavy' : 'light'].toLowerCase()}</button><button data-building-action="remove">Retirar</button></div>` : ''}` : ''}
          <button class="building-test" data-building-action="test">COMPROBAR EDIFICIO</button>
          <button class="building-reset" data-building-action="reset">Reiniciar</button>
          ${criticalChart({
            cost: result.cost, budget: buildingBudget, selected,
            status: !tested ? 'Comprueba el edificio para actualizar el gráfico.' : !result.complete
              ? 'Completa los tramos marcados en naranja y revisa los elementos rojos sin apoyo.' : undefined,
            checks: tested && result.complete ? [
              ...result.beams.map(beam => ({
                id: beam.key, label: `Viga P${beam.floor} · ${axes[beam.a]}–${axes[beam.b]} m`,
                detail: beam.deflectionRatio >= beam.momentRatio ? `Flecha · ${format(beam.deflection * 1000, 1)} mm`
                  : `Momento · ${format(beam.moment, 1)} kN·m`,
                ratio: Math.max(beam.deflectionRatio, beam.momentRatio),
              })),
              ...result.columns.map(column => ({
                id: column.key, label: `Pilar P${column.floor} · eje ${axes[column.i]} m`,
                detail: `Axil · ${format(column.force, 1)} kN`, ratio: column.ratio,
              })),
              ...result.foundationChecks.map(f => ({
                id: `f-${f.axis}`, label: `Cimentación · eje ${axes[f.axis]} m`,
                detail: `Reacción · ${format(f.force, 1)} kN`, ratio: f.force / f.capacity,
              })),
            ] : undefined,
          })}
        </aside>
      </div>
      ${tested ? `<section class="building-result" aria-live="polite">
        <h2 class="${result.passed ? 'pass' : 'fail'}">${result.passed ? 'SUPERADO · ' + result.score + ' pts' : 'NO SUPERADO · 0 pts'}</h2>
        ${result.missing.length ? `<p>Faltan ${result.missing.length} tramos de forjado. Se muestran con una línea naranja.</p>` : ''}
        ${result.unsupported.size ? `<p>Elementos sin apoyo o sin unión al forjado: ${result.unsupported.size}.</p>` : ''}
        ${result.overloaded ? `<p>Elementos o cimentaciones fuera de límite: ${result.overloaded}. Selecciona los marcados en rojo para ver la comprobación.</p>` : ''}
        ${result.cost > buildingBudget ? '<p>Se ha superado el presupuesto.</p>' : ''}
      </section>` : ''}
      <p class="building-note">Forjado ${slab.thickness * 100} cm · peso propio ${slab.thickness * slab.unitWeight} kN/m² · acabados ${format(slab.finishes, 1)} kN/m² · uso general ${slab.occupancy} kN/m². Vigas biapoyadas y pilares a compresión bajo cargas verticales.</p>`
  }

  root.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLElement>('[data-building-node], [data-piece], [data-building-tool], [data-building-grade], [data-building-action], [data-critical]')
    if (!target) return
    const { piece, buildingTool, buildingGrade, buildingAction, buildingNode, critical } = target.dataset
    message = ''
    if (buildingTool) {
      tool = buildingTool as typeof tool
      start = null
      selected = ''
    }
    if (buildingGrade) grade = buildingGrade as Grade
    if (piece && tool === 'inspect') selected = piece
    if (critical !== undefined) {
      selected = critical
      tool = 'inspect'
      start = null
    }
    if (buildingNode !== undefined && tool !== 'inspect') {
      const node = Number(buildingNode)
      if (start === node) start = null
      else if (start === null) start = node
      else {
        const created = createPiece(tool, grade, start, node, pieces)
        if (created.piece) {
          pieces.push(created.piece)
          tested = false
          start = null
        } else message = created.error
      }
    }
    if (buildingAction === 'upgrade' || buildingAction === 'remove') {
      const index = pieces.findIndex(p => pieceKey(p) === selected)
      if (index >= 0) {
        if (buildingAction === 'remove') {
          pieces.splice(index, 1)
          selected = ''
        } else pieces[index].grade = pieces[index].grade === 'light' ? 'heavy' : 'light'
        tested = false
      }
    }
    if (buildingAction === 'test') {
      tested = true
      start = null
    }
    if (buildingAction === 'reset') {
      pieces = []
      start = null
      selected = ''
      tested = false
      tool = 'column'
      grade = 'light'
    }
    render()
    if (critical !== undefined) root.querySelector<HTMLButtonElement>('.critical-row[aria-pressed="true"]')?.focus({ preventScroll: true })
  })
  render()
}
