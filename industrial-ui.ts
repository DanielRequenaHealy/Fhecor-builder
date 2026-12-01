import { criticalChart } from './critical-chart.ts'
import { length } from './engine.ts'
import { bays, clearance, deflectionLimit, industrialBudget, industrialProfiles, roofBarCost, roofCases, roofCost, roofNodes, span, suspendedNode, testRoof,
  type IndustrialGrade, type RoofBar } from './industrial.ts'

const format = (n: number, digits = 0) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits }).format(n)
const metric = (label: string, value: string) => `<div><span>${label}</span><strong>${value}</strong></div>`
const xy = (id: number) => ({ x: 104 + roofNodes[id].x * 23, y: 170 - roofNodes[id].y * 23 })
const line = (a: number, b: number, cls: string, attr = '') => {
  const p = xy(a), q = xy(b)
  return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="${cls}" ${attr}/>`
}

export function mountIndustrial(root: HTMLElement) {
  const bars: RoofBar[] = []
  let grade: IndustrialGrade = 'light'
  let inspecting = false
  let selected: number | null = null
  let start: number | null = null
  let result: ReturnType<typeof testRoof> | null = null
  let message = ''

  const render = () => {
    const cost = roofCost(bars)
    const bar = selected === null ? null : bars[selected]
    const force = selected === null ? null : result?.forces[selected]
    const color = (i: number) => {
      const ratio = result?.forces[i]?.utilization
      return ratio === undefined ? '' : ratio > 1 ? ' over' : ratio >= 0.9 ? ' almost' : ratio >= 0.75 ? ' high' : ' low'
    }
    const instruction = inspecting ? 'Selecciona un perfil o tirante para consultar sus datos.'
      : start === null ? 'Selecciona el primer nodo de la barra.' : 'Selecciona el segundo nodo de la barra.'
    root.innerHTML = `
      <h1>Diseña la cubierta del hangar</h1>
      <div class="metrics">
        ${metric('Luz', span + ' m')}${metric('Presupuesto', format(industrialBudget) + ' cr')}
        ${metric('Coste actual', format(cost) + ' cr')}${metric('Disponible', format(industrialBudget - cost) + ' cr')}
      </div>
      <div class="layout">
        <section class="scene">
          <div class="scene-heading"><h2>Sección transversal</h2><span>Apoyos laterales · 6 vanos de 4 m</span></div>
          <svg class="roof-drawing" viewBox="0 0 760 395" aria-label="Sección transversal del hangar">
            <rect width="760" height="395" fill="#eaf3fa"/>
            <rect x="104" y="177" width="552" height="184" rx="3" fill="#d9e8ef" stroke="#829eaf" stroke-dasharray="6 4"/>
            <path d="M92 174h12v186H92zm564 0h12v186h-12zM73 361h614v9H73z" fill="#657d8d"/>
            <text x="379" y="249" text-anchor="middle" class="roof-clearance">Gálibo libre · ${clearance} m de altura</text>
            <text x="379" y="272" text-anchor="middle" class="building-label small-label">Sin pilares interiores</text>
            <path d="M287 183v21m-5-5 5 5 5-5" stroke="#8e5921" stroke-width="2" fill="none"/>
            <text x="302" y="202" class="building-label small-label">Equipo suspendido · 25 kN</text>
            ${[0, 1, 2].map(row => line(row * (bays + 1), row * (bays + 1) + bays, 'grid')).join('')}
            ${Array.from({ length: bays + 1 }, (_, i) => line(i, i + 2 * (bays + 1), 'grid')).join('')}
            ${bars.map((item, i) => line(item.a, item.b, 'bar ' + item.grade + color(i) + (i === selected ? ' selected' : ''))).join('')}
            ${inspecting ? bars.map((item, i) => line(item.a, item.b, 'hit', `data-roof-bar="${i}"`)).join('') : ''}
            ${roofNodes.map((_, i) => {
              const { x, y } = xy(i)
              const fixed = i === 0 || i === bays
              const mark = result?.marked.includes(i) ? `<circle class="roof-mark" cx="${x}" cy="${y}" r="11"/>` : ''
              return mark + `<circle class="node${start === i ? ' active' : ''}${fixed ? ' anchor' : ''}" cx="${x}" cy="${y}" r="${fixed ? 7 : 6}"
                ${inspecting ? '' : `data-roof-node="${i}"`}><title>${fixed ? 'Apoyo' : i === suspendedNode ? 'Nudo del equipo suspendido' : 'Nudo ' + (i + 1)}</title></circle>`
            }).join('')}
          </svg>
          <p class="building-note" role="status">${message || instruction}</p>
        </section>
        <aside class="tools">
          <h2>Cubierta metálica</h2>
          <div id="roof-profiles">${Object.entries(industrialProfiles).map(([key, p]) =>
            `<button data-roof-grade="${key}" aria-pressed="${!inspecting && grade === key}"><strong>${p.name}</strong><span>${p.price} cr/m</span></button>`).join('')}</div>
          <div class="modes"><button data-roof-action="inspect" aria-pressed="${inspecting}">Consultar</button>
            <button data-roof-action="remove" ${bar ? '' : 'disabled'}>Retirar</button></div>
          ${bar ? `<div class="roof-panel">
            <p><strong>${industrialProfiles[bar.grade].name}</strong> · ${format(length(roofNodes[bar.a], roofNodes[bar.b]), 2)} m</p>
            <p>Coste ${format(roofBarCost(bar), 2)} cr</p>
            ${force ? `<p>${force.caseName} · axil ${format(force.axial, 1)} kN · ${format(force.utilization * 100, 1)} %</p>` : ''}
          </div>` : ''}
          <button class="building-test" data-roof-action="test">COMPROBAR CUBIERTA</button>
          <button class="building-reset" data-roof-action="reset">Reiniciar</button>
          ${criticalChart({
            cost, budget: industrialBudget, selected,
            status: !result ? 'Comprueba la cubierta para actualizar el gráfico.' : !result.forces.length ? result.reason : undefined,
            checks: result?.forces.map((force, i) => ({
              id: i, label: `${industrialProfiles[bars[i].grade].name} · ${i + 1}`,
              detail: `${force.caseName} · ${force.utilization ? (force.axial < 0 ? 'compresión' : 'tracción') : 'sin axil'}`,
              ratio: force.utilization,
            })),
            deflection: result?.deflection != null ? { value: result.deflection, limit: deflectionLimit } : undefined,
          })}
        </aside>
      </div>
      ${result ? `<section class="building-result" aria-live="polite">
        <h2 class="${result.reason ? 'fail' : 'pass'}">${result.reason ? 'NO SUPERADO · 0 pts' : 'SUPERADO · ' + result.score + ' pts'}</h2>
        ${result.reason ? `<p>${result.reason}</p>` : ''}
        ${result.deflection === null ? '' : `<p>Flecha vertical máxima ${format(result.deflection * 1000, 1)} mm · límite ${deflectionLimit * 1000} mm.</p>`}
      </section>` : ''}
      <p class="building-note">Casos: ${roofCases.map(c => c.name).join(' · ')}. Las cargas actúan en los cinco nudos interiores de la línea inferior. Modelo 2D con datos ficticios.</p>`
  }

  root.addEventListener('click', event => {
    const target = (event.target as Element).closest<HTMLElement>('[data-roof-grade], [data-roof-action], [data-roof-node], [data-roof-bar], [data-critical]')
    if (!target) return
    const { roofGrade, roofAction, roofNode, roofBar, critical } = target.dataset
    message = ''
    if (roofGrade) {
      grade = roofGrade as IndustrialGrade
      inspecting = false
      selected = start = null
    }
    if (roofNode !== undefined) {
      const node = Number(roofNode)
      if (start === node) start = null
      else if (start === null) start = node
      else if (bars.some(b => b.a === Math.min(start!, node) && b.b === Math.max(start!, node))) message = 'Ya hay una barra entre esos nodos.'
      else {
        const bar = { a: Math.min(start, node), b: Math.max(start, node), grade }
        if (roofCost(bars) + roofBarCost(bar) > industrialBudget) message = 'La barra supera el presupuesto disponible.'
        else {
          bars.push(bar)
          start = null
          result = null
        }
      }
    }
    if (roofBar !== undefined) selected = Number(roofBar)
    if (critical !== undefined) {
      selected = Number(critical)
      inspecting = true
      start = null
    }
    if (roofAction === 'inspect') {
      inspecting = true
      start = null
    }
    if (roofAction === 'remove' && selected !== null) {
      bars.splice(selected, 1)
      selected = null
      result = null
    }
    if (roofAction === 'test') {
      result = testRoof(bars)
      start = null
    }
    if (roofAction === 'reset') {
      bars.length = 0
      start = selected = null
      result = null
      inspecting = false
      grade = 'light'
    }
    render()
    if (critical !== undefined) root.querySelector<HTMLButtonElement>('.critical-row[aria-pressed="true"]')?.focus({ preventScroll: true })
  })
  render()
}
