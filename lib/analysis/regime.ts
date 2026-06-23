import type { MarketAnalysis, TrendStrength } from '../types'

const STRENGTH_RANK: Record<TrendStrength, number> = { weak: 0, moderate: 1, strong: 2 }

export interface RegimeCheck {
  suitable: boolean
  reason: string
}

/**
 * Modo que el bot usará según el régimen (misma lógica que el motor):
 * lateral o tendencia débil → 'grid' · alcista con fuerza → 'long' · bajista con fuerza → 'cash'.
 * Compartido por el motor (scheduler) y la UI (StartModal) para que coincidan.
 */
export function plannedRegimeMode(
  analysis: Pick<MarketAnalysis, 'trend' | 'trendStrength'>,
  blockStrength: TrendStrength = 'moderate'
): 'grid' | 'long' | 'cash' {
  if (analysis.trend === 'sideways' || STRENGTH_RANK[analysis.trendStrength] < STRENGTH_RANK[blockStrength]) {
    return 'grid'
  }
  return analysis.trend === 'bullish' ? 'long' : 'cash'
}

/**
 * Decide si el mercado es apto para grid-trading.
 *
 * El grid solo rinde en mercado LATERAL: gana de la oscilación, no de la dirección.
 * En tendencia (sobre todo bajista) acumula inventario que se marca a pérdida más
 * rápido de lo que los ciclos generan. Por eso se bloquea cuando hay una tendencia
 * con fuerza >= al umbral configurado.
 */
export function checkGridRegime(
  analysis: Pick<MarketAnalysis, 'trend' | 'trendStrength' | 'priceVsMA20'>,
  blockStrength: TrendStrength = 'moderate'
): RegimeCheck {
  if (
    analysis.trend !== 'sideways' &&
    STRENGTH_RANK[analysis.trendStrength] >= STRENGTH_RANK[blockStrength]
  ) {
    const pct = `${analysis.priceVsMA20 >= 0 ? '+' : ''}${analysis.priceVsMA20.toFixed(1)}%`
    return {
      suitable: false,
      reason: `Mercado en tendencia ${analysis.trend} ${analysis.trendStrength} (precio ${pct} vs MA20). El grid solo rinde en mercado lateral.`,
    }
  }
  return {
    suitable: true,
    reason: `Mercado apto para grid (tendencia ${analysis.trend}/${analysis.trendStrength}).`,
  }
}
