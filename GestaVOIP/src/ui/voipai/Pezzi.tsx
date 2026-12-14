/**
 * Pezzi comuni delle schermate VOIP AI: gruppo a scheda con righe (etichetta a
 * sinistra, valore o interruttore a destra), il marchio dell'operatore e il
 * pallino dello stato di una chiamata.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import type { ReactNode } from 'react'
import { Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native'
import type { Operatore as TipoOperatore, VoceRegistro } from '../../odoo/voipai'
import { raggio, spazio, useColori, type Colori } from '../tema'

export function Gruppo({ titolo, testo, children }: { titolo?: string; testo?: string; children: ReactNode }) {
  const c = useColori()
  return (
    <View style={{ gap: spazio.xs }}>
      {titolo ? <Text style={[s.titolo, { color: c.testo2 }]}>{titolo}</Text> : null}
      <View style={[s.gruppo, { backgroundColor: c.superficie, borderColor: c.bordo }]}>{children}</View>
      {testo ? <Text style={[s.aiuto, { color: c.testo3 }]}>{testo}</Text> : null}
    </View>
  )
}

export function Riga({
  etichetta,
  valore,
  vuoto,
  onPress,
  ultima,
  icona,
  coloreIcona,
  children,
}: {
  etichetta: string
  valore?: string
  vuoto?: string
  onPress?: () => void
  ultima?: boolean
  icona?: keyof typeof Ionicons.glyphMap
  coloreIcona?: string
  children?: ReactNode
}) {
  const c = useColori()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        s.riga,
        !ultima && { borderBottomColor: c.bordo, borderBottomWidth: StyleSheet.hairlineWidth },
        pressed && onPress ? { opacity: 0.6 } : null,
      ]}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      {icona ? <Ionicons name={icona} size={20} color={coloreIcona || c.primario} /> : null}
      <Text style={[s.etichetta, { color: c.testo }]} numberOfLines={2}>
        {etichetta}
      </Text>
      <View style={s.destra}>
        {children ?? (
          <Text style={[s.valore, { color: valore ? c.testo2 : c.testo3 }]} numberOfLines={2}>
            {valore || vuoto || ''}
          </Text>
        )}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={16} color={c.testo3} /> : null}
    </Pressable>
  )
}

export function RigaInterruttore({
  etichetta,
  valore,
  cambia,
  disabilitato,
  ultima,
}: {
  etichetta: string
  valore: boolean
  cambia: (v: boolean) => void
  disabilitato?: boolean
  ultima?: boolean
}) {
  const c = useColori()
  return (
    <Riga etichetta={etichetta} ultima={ultima}>
      <Switch value={valore} onValueChange={cambia} disabled={disabilitato} trackColor={{ true: c.verde }} accessibilityLabel={etichetta} />
    </Riga>
  )
}

const ROSSO_TWILIO = '#F22F46'
const ROSSO_SUNRISE = '#E4002B'

/** Marchio piccolo dell'operatore del numero (VoipTel, Sunrise o Twilio). */
export function MarchioNumero({ operatore, altezza = 16 }: { operatore: TipoOperatore; altezza?: number }) {
  if (operatore === 'sunrise') {
    // Scritta finche' non c'e' il logo ufficiale di Sunrise in assets/.
    return (
      <Text accessibilityLabel="Sunrise" style={{ color: ROSSO_SUNRISE, fontWeight: '700', fontSize: Math.round(altezza * 0.9) }}>
        Sunrise
      </Text>
    )
  }
  if (operatore === 'voiptel') {
    return (
      <Image
        source={require('../../../assets/voiptel.png')}
        style={{ height: altezza, width: (altezza * 480) / 139 }}
        resizeMode="contain"
        accessibilityLabel="VoipTel"
      />
    )
  }
  return (
    <View style={[s.riga2, { gap: 4 }]} accessible accessibilityLabel="Twilio">
      <Image source={require('../../../assets/twilio.png')} style={{ width: altezza, height: altezza, borderRadius: altezza / 5 }} />
      <Text style={{ color: ROSSO_TWILIO, fontWeight: '700', fontSize: Math.round(altezza * 0.85) }}>twilio</Text>
    </View>
  )
}

/** Etichetta colorata piccola («Principale», «AI», «Lead»). */
export function Pillola({ testo, colore, sfondo }: { testo: string; colore: string; sfondo: string }) {
  return (
    <View style={[s.pillola, { backgroundColor: sfondo }]}>
      <Text style={[s.pillolaTesto, { color: colore }]} numberOfLines={1}>
        {testo}
      </Text>
    </View>
  )
}

const PERSE = ['no-answer', 'busy', 'canceled', 'failed']

/** In entrata e senza risposta (occupato, nessuna risposta, annullata, non riuscita). */
export function chiamataPersa(v: Pick<VoceRegistro, 'entrata' | 'stato'>): boolean {
  return v.entrata && PERSE.includes(v.stato)
}

/** Freccia giu' (ricevuta), su (effettuata) o cornetta rossa (persa). */
export function iconaChiamata(v: Pick<VoceRegistro, 'entrata' | 'stato'>, c: Colori): { nome: keyof typeof Ionicons.glyphMap; colore: string } {
  if (chiamataPersa(v)) {
    return { nome: 'call', colore: c.rosso }
  }
  return v.entrata ? { nome: 'arrow-down', colore: c.primario } : { nome: 'arrow-up', colore: c.verde }
}

/** Secondi in «1:05» o «1:02:03». */
export function durata(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const ss = String(sec % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

const s = StyleSheet.create({
  titolo: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginLeft: spazio.s, marginTop: spazio.m },
  aiuto: { fontSize: 13, lineHeight: 18, marginHorizontal: spazio.s },
  gruppo: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spazio.m },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, minHeight: 52, paddingVertical: spazio.xs },
  riga2: { flexDirection: 'row', alignItems: 'center' },
  etichetta: { fontSize: 16, flexShrink: 1 },
  destra: { flex: 1, alignItems: 'flex-end' },
  valore: { fontSize: 16, textAlign: 'right' },
  pillola: { paddingHorizontal: 8, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  pillolaTesto: { fontSize: 12, fontWeight: '700' },
})
