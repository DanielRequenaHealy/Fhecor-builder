import './style.css'
import { budget, columns, deckCost, deckProfile, profiles, truckLoad } from './config.ts'
import { addBar, barCost, barLength, deck, points, potentialScore, testBridge, totalCost, type Bar, type Steel, type Trial } from './game.ts'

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
    build: start === null ? 'Haz clic en el primer nodo de la barra.' : 'Haz clic en el segundo nodo de la barra.',
    inspect: 'Haz clic sobre una barra o un tramo del tablero para consultar sus propiedades.',
    delete: 'Haz clic sobre una barra para eliminarla.',
  }
  get('message').textContent = message || instructions[mode]

  const members = [...deck, ...bars]
  const color = (index: number) => {
    const utilization = trial?.forces[index]?.utilization
    if (utilization === undefined) return ''
    if (utilization > 1) return ' over'
    return utilization >= 0.75 ? ' high' : ' low'
  }
  bridge.innerHTML = `
    <rect width="760" height="395" fill="#edf5fb"/>
    <path d="M0 316H760V395H0Z" fill="#a8d7e9"/>
    <path d="M0 273H120L102 318L71 395H0ZM760 273H640L658 318L689 395H760Z" fill="#c6ced5"/>
    <path d="M0 273H110M650 273H760M143 344H301M358 344H612M112 372H228M271 372H447M501 372H649" stroke="#719bad" stroke-width="2" opacity=".55"/>
    <path d="M113 288h14l10 23h-34z M633 288h14l10 22h-34z" fill="#516879"/>
    <circle cx="634" cy="315" r="3" fill="#516879"/><circle cx="646" cy="315" r="3" fill="#516879"/>
    <path d="M99 315h42M620 321h40" stroke="#516879" stroke-width="3"/>
    <rect x="120" y="81" width="520" height="195" class="grid"/>
    ${points.slice(columns).map((p, i) => {
      const id = i + columns
      return (p.y === 4.5 ? segment(id, id % columns, 'grid') : '')
        + (id % columns === 0 ? segment(id, id + columns - 1, 'grid') : '')
    }).join('')}
    <text x="380" y="360" text-anchor="middle" class="river-label">Río · 12 m</text>
    ${members.map(({a,b}, i) => segment(a, b, (i < deck.length ? 'deck' : `bar ${bars[i - deck.length].steel}`) + color(i) + (inspected === i ? ' selected' : ''))).join('')}
    ${mode === 'build' ? '' : members.map(({a,b}, i) => segment(a, b, 'hit', `data-member="${i}"`)).join('')}
    ${points.map((_, id) => {
      const {x,y} = xy(id)
      return `<circle cx="${x}" cy="${y}" r="${start === id ? 8 : 5}" class="node${start === id ? ' active' : ''}" ${mode === 'build' ? `data-node="${id}"` : ''}/>`
    }).join('')}
    <g id="truck" visibility="hidden" pointer-events="none">
      <path d="M0 0h31v20H0zM31 8h12l8 8v9H31z" fill="#003264" stroke="white" stroke-width="1.5"/>
      <path d="M35 10h7l5 6H35z" fill="#a8d7e9"/>
      <circle cx="10" cy="25" r="5" fill="#263746"/><circle cx="41" cy="25" r="5" fill="#263746"/>
    </g>`

  const member = inspected === null ? null : members[inspected]
  if (member && inspected !== null) {
    const bar = bars[inspected - deck.length]
    const profile = bar ? profiles[bar.steel] : deckProfile
    const force = trial?.forces[inspected]
    get('details').innerHTML = `<strong>${profile.name}</strong>
      <p>${format(barLength({ ...member, steel }), 2)} m · ${bar ? credits(barCost(bar)) : 'Coste fijo del tablero ' + credits(deckCost)}</p>
      <p>Área ${format(profile.area * 1e4, 1)} cm² · E ${format(profile.modulus / 1e6)} GPa</p>
      <p>Tracción ${format(profile.tension)} kN · Compresión nominal ${format(profile.compression)} kN</p>
      ${force ? `<p>Axil crítico ${format(force.axial, 1)} kN · ${percent(force.utilization)}</p>` : ''}`
  } else {
    get('details').textContent = `${bars.length} barras · Tablero fijo ${credits(deckCost)}`
  }
  get('legend').hidden = !trial?.forces.length
  const result = get('result')
  result.hidden = !trial
  if (trial) result.innerHTML = `<h2 class="${trial.failures.length ? 'fail' : 'pass'}">${trial.failures.length ? 'NO SUPERADO' : 'SUPERADO'}</h2>
    <div class="metrics">${metric('Puntuación', format(trial.score) + ' pts')}${metric('Coste total', credits(trial.cost))}
    ${metric('Deformación máxima', trial.displacement === null ? '—' : format(trial.displacement * 1000, 1) + ' mm')}
    ${metric('Utilización máxima', trial.utilization === null ? '—' : percent(trial.utilization))}</div>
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
  steel = button.dataset.steel as Steel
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
get('test').addEventListener('click', () => {
  clearTrial()
  start = null
  trial = testBridge(bars)
  message = `Prueba con ${truckLoad} kN en los ${columns - 2} nodos interiores del tablero.`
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
