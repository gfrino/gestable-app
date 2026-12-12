/**
 * Una chiamata del registro VOIP AI: chi, quando, quanto, esito, chi ha
 * risposto (assistente o collega), il riassunto e la trascrizione. In cima
 * «Richiama»; il contatto e l'opportunita' si aprono nelle loro schermate.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { loc, t } from '../../../i18n'
import { dettaglioChiamata, type DettaglioChiamata } from '../../../odoo/voipai'
import { Caricamento } from '../../../ui/Caricamento'
import { chiamaNumero } from '../../../ui/chiama'
import { Pulsante } from '../../../ui/Pulsante'
import { Testata } from '../../../ui/Testata'
import { raggio, spazio, useColori } from '../../../ui/tema'
import { durata, Gruppo, iconaChiamata, Pillola, Riga } from '../../../ui/voipai/Pezzi'
import { useApp } from '../../../voip/Contesto'

type RigaDati = { etichetta: string; valore: string; icona?: keyof typeof Ionicons.glyphMap; onPress?: () => void }

export default function SchermataChiamata() {
  const c = useColori()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const [ch, setCh] = useState<DettaglioChiamata | null>(null)
  const [errore, setErrore] = useState('')
  const [tutta, setTutta] = useState(false)

  useEffect(() => {
    if (!server || !id) {
      return
    }
    let vivo = true
    dettaglioChiamata(server, Number(id))
      .then((x) => vivo && setCh(x))
      .catch((e: unknown) => vivo && setErrore(e instanceof Error ? e.message : String(e)))
    return () => {
      vivo = false
    }
  }, [server, id])

  if (!ch) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('voipai.registro.dettaglio')} />
        {errore ? <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  const icona = iconaChiamata(ch, c)
  const quando = ch.data ? ch.data.toLocaleString(loc(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
  const lunga = ch.trascrizione.length > 900
  const contatto = ch.contatto
  const lead = ch.leadId
  const righe: RigaDati[] = [
    { etichetta: t('voipai.registro.durata'), valore: ch.durata ? durata(ch.durata) : '—' },
    { etichetta: t('voipai.registro.gestita'), valore: ch.ai ? t('voipai.registro.assistente') : ch.operatore?.nome || t('voipai.registro.collega') },
  ]
  // In entrata dice quale delle nostre linee e' stata chiamata.
  if (ch.entrata && ch.chiamato) {
    righe.push({ etichetta: t('voipai.registro.numeroChiamato'), valore: ch.chiamato })
  }
  if (ch.citta || ch.paese) {
    righe.push({ etichetta: t('voipai.registro.provenienza'), valore: [ch.citta, ch.paese].filter(Boolean).join(', ') })
  }
  if (ch.qualita) {
    righe.push({ etichetta: t('voipai.registro.qualita'), valore: [t(`voipai.qualita.${ch.qualita}`), ch.notaQualita].filter(Boolean).join(' · ') })
  }
  if (contatto) {
    righe.push({
      etichetta: t('voipai.registro.contatto'),
      valore: contatto.nome,
      icona: 'person-circle',
      onPress: () => router.push({ pathname: '/contatti/[id]', params: { id: String(contatto.id) } }),
    })
  }
  if (lead) {
    righe.push({
      etichetta: t('voipai.registro.opportunita'),
      valore: lead.nome,
      icona: 'trending-up',
      onPress: () => router.push({ pathname: '/crm/[id]', params: { id: String(lead.id) } }),
    })
  }

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={ch.contatto?.nome || ch.numero || t('voipai.registro.sconosciuto')} sottotitolo={ch.contatto ? ch.numero : undefined} />
      <ScrollView contentContainerStyle={s.contenuto}>
        <View style={s.testa}>
          <View style={[s.icona, { backgroundColor: c.superficie2 }]}>
            <Ionicons name={icona.nome} size={24} color={icona.colore} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.stato, { color: c.testo }]}>{t(`voipai.stato.${ch.stato}`)}</Text>
            <Text style={[s.quando, { color: c.testo2 }]}>
              {[ch.entrata ? t('voipai.registro.entrata') : t('voipai.registro.uscita'), quando].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <View style={s.pillole}>
            {ch.lead ? <Pillola testo={t('voipai.registro.lead')} colore={c.verde} sfondo={c.verdeTenue} /> : null}
            {ch.ai ? <Pillola testo={t('voipai.registro.ai')} colore={c.primario} sfondo={c.primarioTenue} /> : null}
          </View>
        </View>

        {ch.numero ? <Pulsante testo={t('voipai.registro.richiama')} icona="call" onPress={() => chiamaNumero(sessione, ch.numero, ch.contatto?.nome || '')} /> : null}

        <Gruppo>
          {righe.map((r, i) => (
            <Riga key={r.etichetta} {...r} ultima={i === righe.length - 1} />
          ))}
        </Gruppo>

        {ch.riassunto ? (
          <Gruppo titolo={t('voipai.registro.esitoAi')}>
            <Text style={[s.testo, { color: c.testo }]} selectable>
              {ch.riassunto}
            </Text>
          </Gruppo>
        ) : null}

        <Gruppo titolo={t('voipai.registro.sintesi')}>
          <Text style={[s.testo, { color: ch.sintesi ? c.testo : c.testo3 }]} selectable>
            {ch.sintesi || (ch.statoSintesi === 'pending' ? t('voipai.registro.sintesiInAttesa') : '—')}
          </Text>
        </Gruppo>

        <Gruppo titolo={t('voipai.registro.trascrizione')}>
          <Text style={[s.testo, { color: ch.trascrizione ? c.testo : c.testo3 }]} selectable numberOfLines={lunga && !tutta ? 18 : undefined}>
            {ch.trascrizione || t('voipai.registro.senzaTrascrizione')}
          </Text>
          {lunga && !tutta ? (
            <Pressable onPress={() => setTutta(true)} style={s.altro} accessibilityRole="button">
              <Text style={[s.altroTesto, { color: c.primario }]}>{t('voipai.registro.mostraTutto')}</Text>
            </Pressable>
          ) : null}
        </Gruppo>
      </ScrollView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  errore: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  testa: { flexDirection: 'row', alignItems: 'center', gap: spazio.m },
  icona: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  stato: { fontSize: 18, fontWeight: '700' },
  quando: { fontSize: 14, marginTop: 2 },
  pillole: { flexDirection: 'row', gap: 4 },
  testo: { fontSize: 15, lineHeight: 21, paddingVertical: spazio.m },
  altro: { paddingBottom: spazio.m, borderRadius: raggio.m },
  altroTesto: { fontSize: 15, fontWeight: '600' },
})
