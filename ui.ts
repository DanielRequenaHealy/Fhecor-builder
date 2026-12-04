import { criticalChart } from './critical-chart.ts'
import { mountIndustrial } from './industrial-ui.ts'
import { mountBuilding } from './building-ui.ts'
import './style.css'
import { budget, columns, deckCost, deckProfile, displacementLimit, profiles, truckLoad } from './config.ts'
import { anchorStart, addBar, barCost, barLength, deck, isAnchor, points, potentialScore, testBridge, totalCost, type Bar, type Steel, type Trial } from './game.ts'

const get = (id: string) => document.getElementById(id)!
const bridge = document.querySelector<SVGSVGElement>('#bridge')!
const bars: Bar[] = []
let steel: Steel = 'light'
let mode: 'build' | 'inspect' | 'delete' = 'build'
let start: number | null = null
let inspected: number | null = null
let trial: Trial | null = null
let animation: Animation | null = null
let message = ''
const format = (value: number, digits = 0) => new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always',
}).format(value)
const credits = (value: number) => format(value, Number.isInteger(value) ? 0 : 2) + ' cr'
const percent = (value: number) => format(value * 100, 1) + ' %'
const xy = (id: number) => ({ x: 120 + points[id].x * 43.3333333333, y: 276 - points[id].y * 43.3333333333 })
const segment = (a: number, b: number, cls: string, extra = '') => {
  const p = xy(a)
  const q = xy(b)
  return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="${cls}" ${extra}/>`
}
const metric = (label: string, value: string) => `<div><span>${label}</span><strong>${value}</strong></div>`

function render() {
  const cost = totalCost(bars)
  get('metrics').innerHTML = metric('Presupuesto', credits(budget)) + metric('Coste actual', credits(cost))
    + metric('Disponible', credits(budget - cost)) + metric('Puntuación potencial', format(potentialScore(cost)) + ' pts')
  get('profiles').innerHTML = Object.entries(profiles).map(([key, profile]) =>
    `<button data-steel="${key}" aria-pressed="${mode === 'build' && steel === key}"><strong>${profile.name}</strong><span>${credits(profile.price)}/m</span></button>`).join('')
  document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button => {
    button.setAttribute('aria-pressed', String(mode === button.dataset.mode))
  })
  const instructions = {
    build: start !== null ? 'Elige el segundo nodo para colocar el elemento.'
      : steel === 'cable' ? 'Elige un nodo o un anclaje para empezar el tirante.' : 'Elige el primer nodo de la barra.',
    inspect: 'Haz clic sobre una barra, un tirante o un tramo del tablero para consultar sus propiedades.',
    delete: 'Haz clic sobre una barra o un tirante para retirarlo.',
  }
  get('message').textContent = message || instructions[mode]

  const members = [...deck, ...bars]
  const color = (index: number) => {
    const utilization = trial?.forces[index]?.utilization
    if (utilization === undefined) return ''
    if (utilization > 1) return ' over'
    if (utilization >= 0.9) return ' almost'
    return utilization >= 0.75 ? ' high' : ' low'
  }
  bridge.innerHTML = `
    <defs>
      <linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="#cfe4f4"/><stop offset="1" stop-color="#f8fcff"/></linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stop-color="#83bdcf"/><stop offset="1" stop-color="#3b829c"/></linearGradient>
      <pattern id="soil" width="21" height="14" patternUnits="userSpaceOnUse"><path d="M1 4h6m6 7h5" stroke="#a9b5b7" opacity=".45"/></pattern>
    </defs>
    <rect width="760" height="395" fill="url(#sky)"/>
    <path d="M0 252l75-48 61 19 89-58 81 63 89-45 67 38 81-66 89 66 64-34 64 28v73H0z" fill="#b9ced9" opacity=".46"/>
    <path d="M0 304H760V395H0Z" fill="url(#water)"/>
    <path d="M0 274H120L102 320L71 395H0ZM760 274H640L658 320L689 395H760Z" fill="#d0d6d4"/>
    <path d="M0 282H116L102 320L71 395H0ZM760 282H644L658 320L689 395H760Z" fill="url(#soil)"/>
    <path d="M0 274H117m525 0h118" stroke="#687e80" stroke-width="8"/>
    <path d="M126 324h89m27 0h84m39 0h168m26 0h78M143 344h158m57 0h254M112 372h116m43 0h176m54 0h148" stroke="#e4f6fb" stroke-width="2" opacity=".46"/>
    <path d="M104 285h32v39h-38zM624 285h32l6 39h-38z" fill="#687c88"/>
    <path d="M103 319h32m491 0h33" stroke="#aab9bf" stroke-width="3"/>
    <path d="M117 281h6l6 10h-18zm520 0h6l6 10h-18z" fill="#e1e9ed"/>
    <circle cx="635" cy="295" r="2" fill="#e1e9ed"/><circle cx="645" cy="295" r="2" fill="#e1e9ed"/>
    <rect x="120" y="81" width="520" height="195" class="grid"/>
    ${points.slice(columns, anchorStart).map((p, i) => {
      const id = i + columns
      return (p.y === 4.5 ? segment(id, id % columns, 'grid') : '')
        + (id % columns === 0 ? segment(id, id + columns - 1, 'grid') : '')
    }).join('')}
    <text x="380" y="360" text-anchor="middle" class="river-label">Río · 12 m</text>
    <g id="truck" visibility="hidden" pointer-events="none">
      <path d="M0 0h31v20H0zM31 8h12l8 8v9H31z" fill="#f4b655" stroke="#233346" stroke-width="1.5"/>
      <path d="M35 10h7l5 6H35z" fill="#a8d7e9"/>
      <circle cx="10" cy="25" r="5" fill="#263746"/><circle cx="41" cy="25" r="5" fill="#263746"/>
    </g>
    ${members.map(({a,b}, i) => segment(a, b, (i < deck.length ? 'deck' : `bar ${bars[i - deck.length].steel}`) + color(i) + (inspected === i ? ' selected' : ''))).join('')}
    ${mode === 'build' ? '' : members.map(({a,b}, i) => segment(a, b, 'hit', `data-member="${i}"`)).join('')}
    ${points.map((_, id) => {
      const {x,y} = xy(id)
      const mechanism = trial?.mechanisms.includes(id)
      const deflection = trial?.nodes[id] ?? 0
      const diagnostic = mechanism ? 'mechanism' : deflection > displacementLimit ? 'deflection'
        : deflection > displacementLimit * 0.75 ? 'near-limit' : ''
      const ring = diagnostic ? `<circle cx="${x}" cy="${y}" r="11" class="diagnostic ${diagnostic}"/>` : ''
      const load = trial?.criticalPosition === id
        ? `<path class="load-marker" d="M${x} ${y + 27}v-13m-4 4 4-4 4 4"><title>Posición del camión cuando falla la prueba</title></path>` : ''
      if (isAnchor(id)) {
        const label = id === points.length - 2 ? 'Anclaje izquierdo' : 'Anclaje derecho'
        return `<path d="M${x} ${y}v17m-6 0h12" class="anchor-foot"/>
          <rect x="${x - 7}" y="${y - 7}" width="14" height="14" rx="3"
            class="node anchor${start === id ? ' active' : ''}" ${mode === 'build' && steel === 'cable' ? `data-node="${id}"` : ''}><title>${label}</title></rect>`
      }
      return ring + load + `<circle cx="${x}" cy="${y}" r="${start === id ? 8 : 5}" class="node${start === id ? ' active' : ''}" ${mode === 'build' ? `data-node="${id}"` : ''}/>`
    }).join('')}
`

  const member = inspected === null ? null : members[inspected]
  if (member && inspected !== null) {
    const bar = bars[inspected - deck.length]
    const profile = bar ? profiles[bar.steel] : deckProfile
    const force = trial?.forces[inspected]
    get('details').innerHTML = `<strong>${profile.name}</strong>
      <p>${format(barLength({ ...member, steel }), 2)} m · ${bar ? credits(barCost(bar)) : 'Coste fijo del tablero ' + credits(deckCost)}</p>
      <p>Área ${format(profile.area * 1e4, 1)} cm² · E ${format(profile.modulus / 1e6)} GPa</p>
      <p>Tracción ${format(profile.tension)} kN · ${bar?.steel === 'cable' ? 'Solo tracción' : 'Compresión nominal ' + format(profile.compression) + ' kN'}</p>
      ${force ? `<p>Axil crítico ${format(force.axial, 1)} kN · ${percent(force.utilization)}</p>` : ''}`
  } else {
    get('details').textContent = `${bars.length} barras · Tablero fijo ${credits(deckCost)}`
  }
  get('bridge-critical').innerHTML = criticalChart({
    cost, budget, selected: inspected,
    status: !trial ? 'Comprueba el puente para actualizar el gráfico.'
      : !trial.forces.length ? 'Revisa los nudos marcados antes de comparar utilizaciones.' : undefined,
    checks: trial?.forces.map((force, index) => {
      const bar = bars[index - deck.length]
      const action = !force.utilization ? 'Sin axil' : force.axial < 0 ? 'Compresión' : 'Tracción'
      return { id: index,
        label: bar ? `${profiles[bar.steel].name} · ${index - deck.length + 1}` : `Tablero · tramo ${index + 1}`,
        detail: `${action} · ${format(Math.abs(force.axial), 1)} kN`, ratio: force.utilization }
    }),
    deflection: trial?.displacement != null ? { value: trial.displacement, limit: displacementLimit } : undefined,
  })
  get('legend').hidden = !trial
  document.querySelectorAll<HTMLElement>('[data-diagnostic]').forEach(item => {
    item.hidden = item.dataset.diagnostic === 'forces' ? !trial?.forces.length
      : item.dataset.diagnostic === 'mechanism' ? !trial?.mechanisms.length
      : !trial?.nodes.some(value => value > displacementLimit * 0.75)
  })
  const result = get('result')
  result.hidden = !trial
  if (trial) result.innerHTML = `<h2 class="${trial.failures.length ? 'fail' : 'pass'}">${trial.failures.length ? 'NO SUPERADO' : 'SUPERADO'}</h2>
    <div class="metrics">${metric('Puntuación', format(trial.score) + ' pts')}${metric('Coste total', credits(trial.cost))}
    ${metric('Deformación máxima', trial.displacement === null ? '—' : format(trial.displacement * 1000, 1) + ' mm')}
    ${metric('Utilización máxima', trial.utilization === null ? '—' : percent(trial.utilization))}</div>
    ${trial.criticalPosition === null ? '' : `<p>Posición de carga al interrumpir la prueba: ${format(points[trial.criticalPosition].x, 1)} m desde el estribo izquierdo.</p>`}
    ${trial.failures.map(failure => `<p>${failure}</p>`).join('')}`
}

function clearTrial() {
  animation?.cancel()
  animation = null
  trial = null
}

get('profiles').addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLElement>('[data-steel]')
  if (!button) return
  const next = button.dataset.steel as Steel
  if (next !== steel) start = null
  steel = next
  mode = 'build'
  inspected = null
  message = ''
  render()
})
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button => {
  button.addEventListener('click', () => {
    mode = button.dataset.mode as 'inspect' | 'delete'
    start = null
    inspected = null
    message = ''
    render()
  })
})
bridge.addEventListener('click', event => {
  const target = event.target as SVGElement
  message = ''
  if (target.dataset.node !== undefined) {
    const node = Number(target.dataset.node)
    if (start === null) start = node
    else {
      const error = addBar(bars, { a: start, b: node, steel })
      if (error) message = error
      else {
        start = null
        clearTrial()
      }
    }
  } else if (target.dataset.member !== undefined) {
    const index = Number(target.dataset.member)
    if (mode === 'inspect') inspected = index
    if (mode === 'delete') {
      if (index < deck.length) message = 'El tablero es obligatorio.'
      else {
        bars.splice(index - deck.length, 1)
        clearTrial()
      }
    }
  } else if (mode === 'build') start = null
  render()
})
get('bridge-critical').addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-critical]')
  if (!button) return
  inspected = Number(button.dataset.critical)
  mode = 'inspect'
  start = null
  message = ''
  render()
  get('bridge-critical').querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
})
get('test').addEventListener('click', () => {
  clearTrial()
  start = null
  trial = testBridge(bars)
  message = `Camión de ${truckLoad} kN en ${columns - 2} posiciones, más el peso del tablero.`
  render()
  const truck = get('truck')
  truck.setAttribute('visibility', 'visible')
  animation = truck.animate([
    { transform: 'translate(70px, 246px)' }, { transform: 'translate(655px, 246px)' },
  ], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2200, fill: 'forwards' })
})
get('reset').addEventListener('click', () => {
  bars.length = 0
  start = inspected = null
  mode = 'build'
  steel = 'light'
  message = 'Construcción reiniciada.'
  clearTrial()
  render()
})
render()

mountBuilding(get('building-level'))
mountIndustrial(get('industrial-level'))
document.querySelectorAll<HTMLButtonElement>('[data-level]').forEach(button => {
  button.addEventListener('click', () => {
    const level = button.dataset.level
    get('levels').hidden = level !== 'menu'
    get('bridge-level').hidden = level !== 'bridge'
    get('building-level').hidden = level !== 'building'
    get('industrial-level').hidden = level !== 'industrial'
    document.querySelector<HTMLButtonElement>('[data-level="menu"]')!.hidden = level === 'menu'
    get('level-label').textContent = level === 'bridge' ? 'Nivel 01 · Puente' : level === 'building' ? 'Nivel 02 · Edificación' : level === 'industrial' ? 'Nivel 03 · Industrial' : ''
    window.scrollTo(0, 0)
  })
})
