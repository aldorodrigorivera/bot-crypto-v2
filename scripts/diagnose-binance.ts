/**
 * Diagnóstico del error -2015 "Invalid API-key, IP, or permissions for action".
 * Identifica cuál de las 3 causas típicas aplica: IP no autorizada, falta de
 * permiso de Spot Trading, o key inválida / de otro entorno.
 *
 * Uso:  npx tsx scripts/diagnose-binance.ts
 */
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */
import { BINANCE_TESTNET, BINANCE_DEMO } from '../bot.config'

// Por defecto carga como Next (.env.local con prioridad). Con un argumento de archivo
// (ej. `npx tsx scripts/diagnose-binance.ts .env`) prueba SOLO ese archivo.
const envFileArg = process.argv[2]
if (envFileArg) {
  const fs = require('fs')
  const dotenv = require('dotenv')
  const parsed = dotenv.parse(fs.readFileSync(envFileArg))
  Object.assign(process.env, parsed)
  console.log(`(probando credenciales de: ${envFileArg})`)
} else {
  const { loadEnvConfig } = require('@next/env')
  loadEnvConfig(process.cwd())
}

const mask = (s: string) => (s ? `${s.slice(0, 3)}…${s.slice(-3)} (len ${s.length})` : '(VACÍA)')

async function main() {
  const apiKey = process.env.BINANCE_API_KEY ?? ''
  const secret = process.env.BINANCE_SECRET ?? ''
  const mode = BINANCE_DEMO ? 'DEMO' : BINANCE_TESTNET ? 'TESTNET' : 'PRODUCCIÓN (binance.com)'

  console.log('\n── Configuración ──────────────────────────────')
  console.log('Modo:        ', mode)
  console.log('API key:     ', mask(apiKey))
  console.log('Secret:      ', mask(secret))

  // IP pública saliente (la que ve Binance — compárala con el whitelist de la key)
  let ip = '(desconocida)'
  try { ip = (await (await fetch('https://api.ipify.org?format=json')).json()).ip } catch {}
  console.log('IP saliente: ', ip, '  ← debe estar en el whitelist de la API key')

  const ccxt = require('ccxt')
  const exchange = new ccxt.binance({
    apiKey, secret, enableRateLimit: true, timeout: 30000,
    options: { defaultType: 'spot', adjustForTimeDifference: true, recvWindow: 60000 },
  })
  if (BINANCE_DEMO) {
    const b = 'https://demo-api.binance.com'
    Object.assign(exchange.urls.api, { public: `${b}/api`, private: `${b}/api`, v1: `${b}/api/v1` })
  } else if (BINANCE_TESTNET) {
    exchange.setSandboxMode(true)
  }

  const test = async (label: string, fn: () => Promise<any>) => {
    try { await fn(); console.log(`✅ ${label}`) ; return true }
    catch (e: any) {
      const code = e?.code ?? e?.constructor?.name
      console.log(`❌ ${label} → [${code}] ${e?.message?.slice(0, 160)}`)
      return false
    }
  }

  console.log('\n── Pruebas ────────────────────────────────────')
  // 1. Público (sin auth) — si falla, es red/geo-bloqueo, no la key
  await test('Conectividad pública (fetchTime)', () => exchange.fetchTime())
  // 2. Autenticado de lectura — aquí salta el -2015
  const balOk = await test('Lectura de balance (fetchBalance)', () => exchange.fetchBalance())

  // 3. Permisos exactos de la key (el diagnóstico definitivo)
  console.log('\n── Permisos de la API key ─────────────────────')
  try {
    const r: any = await exchange.sapiGetAccountApiRestrictions()
    console.log('  Lectura habilitada:        ', r.enableReading)
    console.log('  Spot & Margin Trading:     ', r.enableSpotAndMarginTrading)
    console.log('  Restringida por IP:        ', r.ipRestrict)
    console.log('  Retiros habilitados:       ', r.enableWithdrawals)
  } catch (e: any) {
    console.log(`  No se pudieron leer los permisos → [${e?.code}] ${e?.message?.slice(0, 120)}`)
  }

  console.log('\n── Veredicto ──────────────────────────────────')
  if (balOk) {
    console.log('La key autentica bien. Si el bot falla al COLOCAR órdenes pero no al leer,')
    console.log('falta el permiso "Enable Spot & Margin Trading" (arriba debe decir true).')
  } else {
    console.log('La key NO autentica (-2015). Causas, en orden de probabilidad:')
    console.log(`  1. IP NO autorizada: añade ${ip} al whitelist de la key, o quita la restricción de IP.`)
    console.log('  2. Permiso faltante: activa "Enable Spot & Margin Trading" en la key.')
    console.log('  3. Key de otro entorno: estás en', mode, '— la key debe ser de ESE entorno')
    console.log('     (no mezcles keys de testnet.binance.vision con producción binance.com).')
  }
  console.log('')
}

main().catch(e => { console.error(e); process.exit(1) })
