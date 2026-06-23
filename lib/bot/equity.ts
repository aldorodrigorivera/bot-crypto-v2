import type { EquityPnl } from '../types'

/**
 * Calcula el PnL REAL del bot marcando el inventario a mercado.
 *
 * El bot históricamente solo reportaba `realizedUSDC` (ganancia de ciclos
 * cerrados), lo que oculta el XRP comprado y no vendido ("bolsas"). Esta función
 * mide el efecto real del bot sobre el capital:
 *
 *   equityUSDC = ΔUSDC + ΔBase × precioActual
 *
 * Por construcción excluye la deriva de mercado sobre las tenencias iniciales
 * (si el bot no opera, ΔUSDC=0 y ΔBase=0 → equity=0 a cualquier precio).
 * `unrealizedUSDC = equityUSDC − realizedUSDC` aísla las bolsas abiertas.
 */
export function computeEquityPnl(params: {
  initialBase: number
  initialUSDC: number
  initialPrice: number
  currentBase: number
  currentUSDC: number
  currentPrice: number
  realizedUSDC: number
}): EquityPnl {
  const {
    initialBase, initialUSDC, initialPrice,
    currentBase, currentUSDC, currentPrice, realizedUSDC,
  } = params

  const equityUSDC = (currentUSDC - initialUSDC) + (currentBase - initialBase) * currentPrice
  const unrealizedUSDC = equityUSDC - realizedUSDC
  const holdDriftUSDC = initialBase * (currentPrice - initialPrice)

  return {
    realizedUSDC,
    unrealizedUSDC,
    equityUSDC,
    holdDriftUSDC,
    baseInventoryDelta: currentBase - initialBase,
  }
}
