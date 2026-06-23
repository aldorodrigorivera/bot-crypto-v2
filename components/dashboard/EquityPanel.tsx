'use client'

import { useBotStore } from '@/store/bot'
import { useShallow } from 'zustand/react/shallow'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import { Scale, Info, AlertTriangle, CheckCircle2 } from 'lucide-react'

const fmt = (n: number, d = 4) => `${n >= 0 ? '+' : ''}${n.toFixed(d)}`
const colorFor = (n: number) => (n > 0 ? 'text-green-500' : n < 0 ? 'text-red-500' : 'text-muted-foreground')

export function EquityPanel() {
  const { equity, pair, mode } = useBotStore(useShallow(s => ({
    equity: s.equity,
    pair: s.pair,
    mode: s.mode,
  })))

  const [base] = pair.split('/')

  // El PnL real solo se calcula en modo real con baseline (no en mock)
  if (!equity) {
    return (
      <Card className="border-border/50 bg-card/50 backdrop-blur">
        <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
            <Scale className="h-4 w-4" /> PnL Real (equity)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No disponible {mode !== 'PRODUCCIÓN' ? `en modo ${mode}` : '(bot sin iniciar)'}.
            El PnL real marca el inventario a mercado y requiere balances reales.
          </p>
        </CardContent>
      </Card>
    )
  }

  const { realizedUSDC, unrealizedUSDC, equityUSDC, baseInventoryDelta } = equity
  // La ganancia realizada "engaña" si es positiva pero el inventario colgado la anula
  const misleading = realizedUSDC > 0.01 && unrealizedUSDC < -0.01
  const bagsValue = Math.abs(unrealizedUSDC)

  return (
    <Card className="border-border/50 bg-card/50 backdrop-blur">
      <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
        <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
          <Scale className="h-4 w-4" /> PnL Real (equity)
          <Tooltip>
            <TooltipTrigger asChild>
              <Info className="h-3 w-3 text-muted-foreground/50 cursor-help hover:text-muted-foreground transition-colors" />
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-xs leading-relaxed">
              <p className="font-semibold">El número honesto.</p>
              <p className="text-muted-foreground">
                Efecto real del bot sobre tu capital: <span className="font-mono text-foreground">ΔUSDT + ΔXRP × precio</span>.
                Incluye el inventario comprado y aún no vendido (las &quot;bolsas&quot;), que la ganancia
                realizada de ciclos oculta.
              </p>
            </TooltipContent>
          </Tooltip>
        </CardTitle>
        <span className={cn('text-2xl font-bold tabular-nums', colorFor(equityUSDC))}>
          {fmt(equityUSDC, 2)} USDT
        </span>
      </CardHeader>

      <CardContent className="space-y-2">
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Realizada (ciclos)</span>
            <span className={cn('font-medium tabular-nums', colorFor(realizedUSDC))}>{fmt(realizedUSDC)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">No realizado (inventario)</span>
            <span className={cn('font-medium tabular-nums', colorFor(unrealizedUSDC))}>{fmt(unrealizedUSDC)}</span>
          </div>
          <div className="flex items-center justify-between col-span-2">
            <span className="text-muted-foreground">Inventario neto acumulado</span>
            <span className="font-medium tabular-nums text-foreground">{fmt(baseInventoryDelta)} {base}</span>
          </div>
        </div>

        <Separator className="bg-border/50" />

        {misleading ? (
          <div className="flex items-start gap-2 rounded-md bg-yellow-500/10 border border-yellow-500/30 p-2 text-xs text-yellow-600 dark:text-yellow-400">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              La ganancia realizada de <span className="font-semibold">{fmt(realizedUSDC, 2)} USDT</span> es
              engañosa: tienes <span className="font-semibold">~{bagsValue.toFixed(2)} USDT</span> en inventario
              colgado. El resultado real es <span className="font-semibold">{fmt(equityUSDC, 2)} USDT</span>.
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className={cn('h-4 w-4 shrink-0', colorFor(equityUSDC))} />
            <span>
              {equityUSDC >= 0
                ? 'El PnL realizado y el inventario están alineados — ganancia real.'
                : 'El bot está en pérdida real (equity negativo).'}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
