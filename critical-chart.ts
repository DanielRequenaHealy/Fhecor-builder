export interface CriticalCheck {
  id: string | number
  label: string
  detail: string
  ratio: number
}

interface ChartOptions {
  cost: number
  budget: number
  selected?: string | number | null
  checks?: CriticalCheck[]
  status?: string
  deflection?: { value: number; limit: number }
}

const number = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })
const percent = (ratio: number) => number.format(100 * ratio) + ' %'
const credits = (value: number) => number.format(value) + ' cr'

export function criticalChart({ cost, budget, selected, checks, status, deflection }: ChartOptions) {
  const ranked = [...(checks ?? [])].sort((a, b) => b.ratio - a.ratio).slice(0, 5)
  const scale = Math.max(1.15, ...ranked.map(check => check.ratio * 1.03))
  const spend = cost / budget
  return `<section class="critical-chart" aria-label="Comprobaciones críticas">
    <h2>Comprobaciones críticas</h2>
    <div class="critical-budget">
      <span>Presupuesto consumido</span><strong>${percent(spend)}</strong>
      <div class="critical-track"><span class="critical-fill${spend > 1 ? ' over' : ''}" style="width:${Math.min(1, spend) * 100}%"></span></div>
      <small>${credits(cost)} de ${credits(budget)}</small>
    </div>
    ${status ? `<p class="critical-status">${status}</p>` : ''}
    ${ranked.length ? `<div class="critical-plot" style="--limit:${100 / scale}%">
      <div class="critical-axis" aria-hidden="true"><span>100 %</span></div>
      ${ranked.map(({ id, label, detail, ratio }) => {
        const color = ratio > 1 ? 'over' : ratio >= 0.9 ? 'almost' : ratio >= 0.75 ? 'high' : 'low'
        return `<button class="critical-row" data-critical="${id}" aria-pressed="${selected === id}">
          <span class="critical-label">${label}</span><strong>${percent(ratio)}</strong>
          <small>${detail}</small>
          <span class="critical-track"><span class="critical-fill ${color}" style="width:${ratio / scale * 100}%"></span><span class="critical-limit"></span></span>
        </button>`
      }).join('')}
    </div>` : ''}
    ${deflection ? `<div class="critical-deflection"><span>Flecha vertical máxima</span>
      <strong class="${deflection.value > deflection.limit ? 'fail' : ''}">${number.format(deflection.value * 1000)} / ${number.format(deflection.limit * 1000)} mm</strong>
    </div>` : ''}
  </section>`
}
