/**
 * Sweep de backtest: descarga datos reales de XRP/USDT y simula muchas
 * geometrías de grid (niveles × rango) para encontrar la mejor configuración
 * empíricamente, en vez de adivinar.
 *
 * Uso:  npx tsx scripts/backtest-sweep.ts [días] [par]
 *   p.ej. npx tsx scripts/backtest-sweep.ts 30 XRP/USDT
 */
import { loadHistoricalData } from '../lib/backtesting/dataLoader'
import { simulateGrid } from '../lib/backtesting/simulator'
import { calculateMetrics } from '../lib/backtesting/metrics'
import { buildGridLevels } from '../lib/bot/grid'
import { GRID_CONFIGS, BINANCE_FEE_PERCENT } from '../lib/config'
import type { AppConfig, OHLCVCandle } from '../lib/types'

/**
 * Simulación HONESTA: marca a mercado el inventario que queda al final
 * (XRP comprado y no vendido) y compara contra buy & hold.
 * Devuelve retorno del grid, retorno de hold, y alpha (grid − hold).
 */
function simulateEquity(
  candles: OHLCVCandle[], levels: number, range: number
): { gridRet: number; holdRet: number; alpha: number; breaks: number } {
  const fee = BINANCE_FEE_PERCENT / 100
  const P0 = candles[0].open
  const cfg = { ...GRID_CONFIGS.balanced, gridLevels: levels, gridRangePercent: range }
  const A = 10 / P0 // ~$10 por nivel (consistente entre configs)

  let gridLevelsArr = buildGridLevels(P0, cfg, A)
  let gridMin = gridLevelsArr[0].price
  let gridMax = gridLevelsArr[gridLevelsArr.length - 1].price
  const step = (gridMax - gridMin) / (levels - 1)

  type Ord = { side: 'buy' | 'sell'; price: number }
  let orders = new Map<number, Ord>()
  const seed = (price: number) => {
    orders = new Map()
    gridLevelsArr = buildGridLevels(price, cfg, A)
    gridMin = gridLevelsArr[0].price
    gridMax = gridLevelsArr[gridLevelsArr.length - 1].price
    for (const l of gridLevelsArr) {
      if (l.side === 'buy' && l.price < price) orders.set(l.price, { side: 'buy', price: l.price })
      else if (l.side === 'sell' && l.price > price) orders.set(l.price, { side: 'sell', price: l.price })
    }
  }
  seed(P0)

  // Capital inicial: USDC para cubrir todas las compras, XRP para cubrir todas las ventas
  const buyCount = [...orders.values()].filter(o => o.side === 'buy').length
  const sellCount = [...orders.values()].filter(o => o.side === 'sell').length
  let usdc = buyCount * A * P0 * 1.05
  let base = sellCount * A * 1.05
  const startEquity = usdc + base * P0
  let breaks = 0

  for (const c of candles) {
    for (const [price, o] of orders) {
      if (o.side === 'sell' && c.high >= price && base >= A) {
        usdc += price * A * (1 - fee); base -= A
        orders.delete(price)
        const bp = price - step
        if (bp > gridMin) orders.set(bp, { side: 'buy', price: bp })
      }
    }
    for (const [price, o] of orders) {
      if (o.side === 'buy' && c.low <= price && usdc >= price * A) {
        usdc -= price * A * (1 + fee); base += A
        orders.delete(price)
        const sp = price + step
        if (sp < gridMax) orders.set(sp, { side: 'sell', price: sp })
      }
    }
    if (c.close < gridMin || c.close > gridMax) { breaks++; seed(c.close) }
  }

  const Pf = candles[candles.length - 1].close
  const endEquity = usdc + base * Pf
  const holdEquity = startEquity - base * P0 + base * P0 // hold = inventario inicial sin operar
  // hold real: mantener la asignación inicial (usdc_0 + base_0 × Pf)
  const usdc0 = buyCount * A * P0 * 1.05
  const base0 = sellCount * A * 1.05
  const holdEnd = usdc0 + base0 * Pf
  const gridRet = ((endEquity - startEquity) / startEquity) * 100
  const holdRet = ((holdEnd - startEquity) / startEquity) * 100
  void holdEquity
  return { gridRet, holdRet, alpha: gridRet - holdRet, breaks }
}

const DAYS = Number(process.argv[2] ?? 30)
const PAIR = process.argv[3] ?? 'XRP/USDT'

// Benchmarks solo para marcar passed/failed (no afectan el ranking)
const benchmarks: AppConfig['backtest'] = {
  enabled: true, days: DAYS, minTrades: 30, minWinRate: 35,
  minProfitFactor: 1.3, maxDrawdown: 15, minSharpe: 0.8,
}

// Geometrías a probar
const LEVELS = [5, 8, 10, 12, 14, 16, 20, 24]
const RANGES = [3, 4, 5, 6, 8, 10]

interface Row {
  levels: number; range: number; step: number
  cycles: number; winRate: number; pf: number; maxDD: number
  ret: number; net: number; breaks: number; score: number; passed: boolean
  gridRet: number; holdRet: number; alpha: number
}

async function main() {
  console.log(`\nDescargando ${DAYS} días de ${PAIR} (15m) desde Binance...`)
  const candles = await loadHistoricalData({ pair: PAIR, timeframe: '15m', days: DAYS })
  const durationDays = (candles[candles.length - 1].timestamp - candles[0].timestamp) / 86_400_000
  const first = candles[0].open
  const last = candles[candles.length - 1].close
  const hi = Math.max(...candles.map(c => c.high))
  const lo = Math.min(...candles.map(c => c.low))
  console.log(
    `${candles.length} velas · ${durationDays.toFixed(1)} días\n` +
    `Precio: open ${first.toFixed(4)} → close ${last.toFixed(4)} ` +
    `(${(((last - first) / first) * 100).toFixed(1)}%) · rango ${lo.toFixed(4)}–${hi.toFixed(4)} ` +
    `(${(((hi - lo) / lo) * 100).toFixed(1)}%)\n`
  )

  const rows: Row[] = []
  for (const levels of LEVELS) {
    for (const range of RANGES) {
      // Mutar el preset 'balanced' y simular sobre los mismos datos
      GRID_CONFIGS.balanced.gridLevels = levels
      GRID_CONFIGS.balanced.gridRangePercent = range
      const sim = simulateGrid({ candles, configName: 'balanced' })
      const m = calculateMetrics(sim, benchmarks, levels, durationDays)
      const eq = simulateEquity(candles, levels, range)
      rows.push({
        levels, range, step: range / (levels - 1),
        cycles: m.completedCycles, winRate: m.winRate, pf: m.profitFactor,
        maxDD: m.maxDrawdown, ret: m.totalReturn, net: m.netProfitUSDC,
        breaks: m.gridBreaks, score: m.score, passed: m.passed,
        gridRet: eq.gridRet, holdRet: eq.holdRet, alpha: eq.alpha,
      })
    }
  }

  // Ordenar por ALPHA (grid vs hold) — la métrica honesta
  rows.sort((a, b) => b.alpha - a.alpha)

  const f = (n: number, w: number, d = 2) => (Number.isFinite(n) ? n.toFixed(d) : '∞').padStart(w)
  console.log('Columnas: cycRet%=ganancia realizada de ciclos | gridRet%=equity real (mark-to-market) | holdRet%=buy&hold | alpha=grid−hold\n')
  console.log('lvls  rng  step%  cycles   WR%   cycRet% gridRet% holdRet%  alpha%  breaks')
  console.log('─'.repeat(80))
  for (const r of rows.slice(0, 20)) {
    console.log(
      `${String(r.levels).padStart(4)} ${String(r.range).padStart(4)} ${f(r.step, 6)} ` +
      `${String(r.cycles).padStart(7)} ${f(r.winRate, 6, 1)} ${f(r.ret, 8)} ${f(r.gridRet, 8)} ` +
      `${f(r.holdRet, 8)} ${f(r.alpha, 7)} ${String(r.breaks).padStart(6)}`
    )
  }

  const best = rows[0]
  console.log('\n' + '═'.repeat(80))
  console.log(
    `MEJOR POR ALPHA: ${best.levels} niveles · ±${best.range}% · paso ${best.step.toFixed(2)}% → ` +
    `alpha ${best.alpha > 0 ? '+' : ''}${best.alpha.toFixed(2)}% ` +
    `(grid ${best.gridRet.toFixed(1)}% vs hold ${best.holdRet.toFixed(1)}%) en ${durationDays.toFixed(0)} días`
  )
  const positive = rows.filter(r => r.alpha > 0).length
  console.log(`Configs con alpha positivo: ${positive}/${rows.length}`)
  console.log('═'.repeat(80) + '\n')
}

main().catch(err => { console.error(err); process.exit(1) })
