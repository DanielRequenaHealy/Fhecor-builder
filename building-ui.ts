import { axes, beamProfiles, buildingBudget, columnProfiles, evaluateBuilding, fixedFloorCost, initialBuilding, slab, stripWidth,
  type Floor, type Grade } from './building.ts'

const format = (n: number, digits = 0) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(n)
const metric = (label: string, value: string) => `<div><span>${label}</span><strong>${value}</strong></div>`
const utilization = (ratio: number) => ratio > 1 ? ' over' : ratio >= 0.9 ? ' almost' : ratio >= 0.75 ? ' high' : ' low'
const x = (i: number) => 105 + i * 137.5
const y = (floor: number) => 334 - floor * 109
const story = (floor: Floor) => floor === 0 ? 'Nivel 1' : 'Nivel 2'

export function mountBuilding(root: HTMLElement) {
  let design = initialBuilding()
  let selected = '0-1-3'
  let tested = false

  const render = () => {
    const result = evaluateBuilding(design)
    const beam = result.beams.find(item => item.key === selected)
    const column = result.columns.find(item => `c-${item.floor}-${item.i}` === selected)
    const grade = beam?.grade ?? column?.grade
    const details = beam ? [
      `${story(beam.floor)} · luz ${beam.span} m`,
      `Área tributaria ${format(beam.area)} m² · ancho ${stripWidth} m`,
      `Carga base ${format(beam.uniform, 2)} kN/m${beam.archiveLength ? ` · archivo +${(slab.archive - slab.occupancy) * stripWidth} kN/m en ${beam.archiveLength} m` : ''}`,
      ...(beam.transferred ? [`Carga de pilares superiores ${format(beam.transferred, 1)} kN`] : []),
      `Reacciones izq./der. ${format(beam.left, 1)} / ${format(beam.right, 1)} kN`,
      `Momento ${format(beam.moment, 1)} / ${beamProfiles[beam.grade].moment} kN·m`,
      `Flecha ${format(beam.deflection * 1000, 1)} / ${format(beam.span / 360 * 1000, 1)} mm`,
    ] : column ? [
      `${story(column.floor)} · eje ${axes[column.i]} m`,
      `Axil ${format(column.force, 1)} / ${columnProfiles[column.grade].compression} kN`,
    ] : ['Selecciona una viga o un pilar en el alzado.']
    root.innerHTML = `
      <h1>Diseña un edificio de dos plantas</h1>
      <div class="metrics">
        ${metric('Presupuesto', format(buildingBudget) + ' cr')}
        ${metric('Coste actual', format(result.cost) + ' cr')}
        ${metric('Disponible', format(buildingBudget - result.cost) + ' cr')}
        ${metric('Forjados', format(fixedFloorCost) + ' cr')}
      </div>
      <div class="layout">
        <section class="scene">
          <div class="scene-heading"><h2>Alzado estructural</h2><span>Franja tributaria de ${stripWidth} m</span></div>
          <svg class="building-drawing" viewBox="0 0 760 395" aria-label="Alzado de dos plantas">
            <rect width="760" height="395" fill="#eaf3fa"/>
            <rect x="${x(0)}" y="${y(2)}" width="550" height="218" fill="#fff"/>
            <rect x="${x(1)}" y="${y(1)}" width="275" height="109" fill="#e1effa"/>
            <rect x="${x(2)}" y="${y(2)}" width="137.5" height="109" fill="#fbe7b8"/>
            <path d="M75 334h610v20H75z" fill="#b9c9d2"/>
            <text x="380" y="310" text-anchor="middle" class="building-label">Sala diáfana · 6 m</text>
            <text x="449" y="161" text-anchor="middle" class="building-label">Archivo</text>
            <text x="449" y="182" text-anchor="middle" class="building-label small-label">${slab.archive} kN/m² de uso</text>
            ${axes.map((axis, i) => `<path d="M${x(i)} 89V352" class="building-axis"/><text x="${x(i)}" y="375" text-anchor="middle" class="building-label small-label">${axis} m</text>`).join('')}
            ${result.columns.map(c => {
              const key = `c-${c.floor}-${c.i}`
              return `<line x1="${x(c.i)}" x2="${x(c.i)}" y1="${y(c.floor)}" y2="${y(c.floor + 1)}"
                class="building-piece${c.grade === 'heavy' ? ' heavy-piece' : ''}${tested ? utilization(c.ratio) : ''}${selected === key ? ' chosen' : ''}"
                data-piece="${key}"><title>Pilar · ${story(c.floor)} · eje ${axes[c.i]} m</title></line>`
            }).join('')}
            ${result.beams.map(b => `<line x1="${x(b.a)}" x2="${x(b.b)}" y1="${y(b.floor + 1)}" y2="${y(b.floor + 1)}"
              class="building-piece${b.grade === 'heavy' ? ' heavy-piece' : ''}${tested ? utilization(Math.max(b.momentRatio, b.deflectionRatio)) : ''}${selected === b.key ? ' chosen' : ''}"
              data-piece="${b.key}"><title>Viga · ${story(b.floor)} · ${b.span} m</title></line>`).join('')}
          </svg>
          <p class="building-note">Selecciona una pieza para ver cómo recibe y transmite la carga. Los pilares se editan por eje.</p>
        </section>
        <aside class="tools">
          <h2>Pilares por planta</h2>
          ${([0, 1] as const).map(floor => `<div class="column-controls"><span>${story(floor)}</span>
            ${axes.map((axis, i) => {
              const fixed = i === 0 || i === 4 || (floor === 0 && i === 2)
              return `<button data-column="${floor}-${i}" aria-pressed="${!!design.columns[floor][i]}" ${fixed ? 'disabled' : ''} title="${axis} m${fixed ? (i === 2 ? ' · sala libre' : ' · pilar fijo') : ''}">${axis}</button>`
            }).join('')}
          </div>`).join('')}
          <h2 class="inspection-heading">${beam ? 'Viga seleccionada' : column ? 'Pilar seleccionado' : 'Ficha técnica'}</h2>
          <div class="building-properties">${details.map(item => `<p>${item}</p>`).join('')}</div>
          ${grade ? `<div class="modes">${(['light', 'heavy'] as const).map(g => `<button data-grade="${g}" aria-pressed="${grade === g}">${g === 'light' ? 'Ligero' : 'Reforzado'}<br>${(beam ? beamProfiles : columnProfiles)[g].price} cr/m</button>`).join('')}</div>` : ''}
          <button class="building-test" data-building-action="test">COMPROBAR EDIFICIO</button>
          <button class="building-reset" data-building-action="reset">Reiniciar</button>
        </aside>
      </div>
      ${tested ? `<section class="building-result" aria-live="polite">
        <h2 class="${result.passed ? 'pass' : 'fail'}">${result.passed ? 'SUPERADO · ' + result.score + ' pts' : 'NO SUPERADO · 0 pts'}</h2>
        ${result.failures ? `<p>Elementos fuera de límite: ${result.failures}. Selecciona los marcados en rojo para ver la comprobación.</p>` : ''}
        ${result.cost > buildingBudget ? '<p>Se ha superado el presupuesto.</p>' : ''}
      </section>` : ''}
      <p class="building-note">Forjado ${slab.thickness * 100} cm · peso propio ${slab.thickness * slab.unitWeight} kN/m² · acabados ${format(slab.finishes, 1)} kN/m² · uso general ${slab.occupancy} kN/m². Vigas biapoyadas y pilares a compresión bajo cargas verticales.</p>`
  }

  root.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLElement>('[data-piece], [data-column], [data-grade], [data-building-action]')
    if (!target) return
    const { piece, column, grade, buildingAction } = target.dataset
    if (piece) selected = piece
    if (column) {
      const [floor, axis] = column.split('-').map(Number) as [Floor, number]
      if (target.hasAttribute('disabled')) return
      design.columns[floor][axis] = design.columns[floor][axis] ? null : 'light'
      selected = design.columns[floor][axis] ? `c-${floor}-${axis}` : ''
      tested = false
    }
    if (grade) {
      if (selected.startsWith('c-')) {
        const [, floor, axis] = selected.split('-').map(Number) as [number, Floor, number]
        design.columns[floor][axis] = grade as Grade
      } else {
        design.beams[selected] = grade as Grade
      }
      tested = false
    }
    if (buildingAction === 'test') tested = true
    if (buildingAction === 'reset') {
      design = initialBuilding()
      selected = '0-1-3'
      tested = false
    }
    render()
  })
  render()
}
