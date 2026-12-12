/**
 * Diagnostica di una chiamata, mandata a Odoo alla fine (VOIP AI 2.59+,
 * /ai_telemarketing/mobile/call_diag): cosi' un «non si sentiva» si controlla
 * anche dopo, accanto ai dati di Asterisk sulla stessa chiamata.
 *
 * Mai numeri di telefono o nomi: solo codici, stati e contatori dell'audio.
 * Un rapporto che non parte non deve mai disturbare la telefonata.
 */

import * as Application from 'expo-application'
import * as Updates from 'expo-updates'
import { Platform } from 'react-native'

const MAX_EVENTI = 60
const OGNI_MS = 5_000

type Pc = { getStats?: () => Promise<unknown>; iceConnectionState?: string; connectionState?: string }

export type Diagnostica = {
  inizio: number
  eventi: string[]
  rtp: Record<string, number>
  ice?: string
  codice?: number
  motivo?: string
  timer: ReturnType<typeof setInterval> | null
}

export function nuova(): Diagnostica {
  return { inizio: Date.now(), eventi: [], rtp: {}, timer: null }
}

export function evento(d: Diagnostica | undefined, testo: string) {
  if (!d) {
    return
  }
  if (d.eventi.length >= MAX_EVENTI) {
    d.eventi.shift()
  }
  d.eventi.push(`${Math.round((Date.now() - d.inizio) / 1000)}s ${testo}`)
}

function righe(report: unknown): Record<string, unknown>[] {
  if (!report) {
    return []
  }
  const r = report as { values?: () => Iterable<unknown> }
  const elenco = typeof r.values === 'function' ? Array.from(r.values()) : Object.values(report as object)
  return elenco.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** Legge i contatori dell'audio. L'ultima lettura resta: a chiamata chiusa getStats non risponde piu'. */
export async function campiona(d: Diagnostica, pc: Pc | null | undefined) {
  if (!pc?.getStats) {
    return
  }
  d.ice = pc.iceConnectionState || d.ice
  const nuovo: Record<string, number> = {}
  for (const s of righe(await pc.getStats())) {
    const audio = s.kind === 'audio' || s.mediaType === 'audio'
    const metti = (chiave: string, v: unknown, per = 1) => {
      const n = num(v)
      if (n !== undefined) {
        nuovo[chiave] = Math.round(n * per * 100) / 100
      }
    }
    if (s.type === 'inbound-rtp' && audio) {
      metti('packets_received', s.packetsReceived)
      metti('packets_lost', s.packetsLost)
      metti('jitter_ms', s.jitter, 1000)
      metti('bytes_received', s.bytesReceived)
    } else if (s.type === 'outbound-rtp' && audio) {
      metti('packets_sent', s.packetsSent)
      metti('bytes_sent', s.bytesSent)
    } else if (s.type === 'remote-inbound-rtp' && audio) {
      metti('remote_packets_lost', s.packetsLost)
      metti('remote_jitter_ms', s.jitter, 1000)
      metti('rtt_ms', s.roundTripTime, 1000)
    } else if (s.type === 'candidate-pair' && (s.nominated || s.selected) && s.state === 'succeeded') {
      metti('pair_rtt_ms', s.currentRoundTripTime, 1000)
    }
  }
  if (Object.keys(nuovo).length) {
    d.rtp = nuovo
  }
}

export function avvia(d: Diagnostica | undefined, pc: Pc | null | undefined) {
  if (!d || !pc || d.timer) {
    return
  }
  const giro = () => {
    campiona(d, pc).catch(() => undefined)
  }
  giro()
  d.timer = setInterval(giro, OGNI_MS)
}

export function ferma(d: Diagnostica | undefined) {
  if (d?.timer) {
    clearInterval(d.timer)
    d.timer = null
  }
}

export function rapporto(d: Diagnostica, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    ...extra,
    sip_final_code: d.codice ?? null,
    sip_reason: d.motivo ?? null,
    ice_state: d.ice ?? null,
    rtp: d.rtp,
    durata_s: Math.round((Date.now() - d.inizio) / 1000),
    eventi: d.eventi,
    app_version: Application.nativeApplicationVersion,
    build: Application.nativeBuildVersion,
    update_id: Updates.updateId ?? null,
    platform: `${Platform.OS} ${String(Platform.Version)}`,
  }
}
