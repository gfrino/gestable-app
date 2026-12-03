/**
 * Un pagamento (account.payment): importo, incasso o uscita, stato, conto,
 * metodo, causale, le fatture che ha pagato (si aprono nell'app) e, con il
 * modulo FP, l'Allocation da cui sono usciti i soldi.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../../i18n'
import { iconaAllocazione } from '../../../odoo/fp'
import { dettaglioPagamento, MODELLO_PAGAMENTO, type DettaglioPagamento } from '../../../odoo/pagamenti'
import { apriInOdooWeb } from '../../../ui/apriRecord'
import { Caricamento } from '../../../ui/Caricamento'
import { data } from '../../../ui/formatoCrm'
import { coloreStato, coloreStatoPagamento, importo, testoStato, testoStatoPagamento } from '../../../ui/formatoFatturazione'
import { IconaAllocazione } from '../../../ui/formatoFp'
import { Pulsante } from '../../../ui/Pulsante'
import { Registro } from '../../../ui/Registro'
import { Testata } from '../../../ui/Testata'
import { raggio, spazio, useColori } from '../../../ui/tema'
import { useApp } from '../../../voip/Contesto'

export default function SchedaPagamento() {
  const c = useColori()
  const router = useRouter()
  const { id: idTesto } = useLocalSearchParams<{ id: string }>()
  const id = Number(idTesto) || 0
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const [p, setP] = useState<DettaglioPagamento | null>(null)
  const [problema, setProblema] = useState('')
  const [ricarica, setRicarica] = useState(false)
  const [versione, setVersione] = useState(0)

  const aggiorna = useCallback(async () => {
    if (!server || !id) {
      return
    }
    try {
      const d = await dettaglioPagamento(server, id)
      if (d) {
        setP(d)
        setProblema('')
        setVersione((v) => v + 1)
      } else {
        setProblema(t('fatturazione.pagamentoNonTrovato'))
      }
    } catch (e) {
      setProblema(e instanceof Error ? e.message : String(e))
    }
  }, [server, id])

  useFocusEffect(
    useCallback(() => {
      void aggiorna()
    }, [aggiorna]),
  )

  async function tiraGiu() {
    setRicarica(true)
    await aggiorna()
    setRicarica(false)
  }

  if (!p) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('fatturazione.pagamenti')} />
        {problema ? <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  const colore = coloreStatoPagamento(p.stato, c)
  const tipo = p.interno ? t('fatturazione.trasferimento') : p.entrata ? t('fatturazione.incasso') : t('fatturazione.uscita')

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={p.nome || t('fatturazione.bozza')} sottotitolo={tipo} />
      <ScrollView contentContainerStyle={s.contenuto} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} tintColor={c.primario} />}>
        {/* Importo e stato */}
        <View style={[s.sezione, s.testa, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
          <View style={[s.freccia, { backgroundColor: p.entrata ? c.verdeTenue : c.superficie2 }]}>
            <Ionicons name={p.interno ? 'swap-horizontal' : p.entrata ? 'arrow-down' : 'arrow-up'} size={26} color={p.entrata ? c.verde : c.testo2} />
          </View>
          <Text style={[s.grande, { color: p.entrata ? c.verde : c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
            {`${p.entrata ? '+' : '−'}${importo(p.importo, p.valuta)}`}
          </Text>
          <View style={s.pillole}>
            <View style={[s.pillola, { backgroundColor: colore.sfondo }]}>
              <Text style={[s.pillolaTesto, { color: colore.testo }]} numberOfLines={1}>
                {testoStatoPagamento(p.stato)}
              </Text>
            </View>
            <Text style={[s.piccolo, { color: c.testo3 }]}>{data(p.data)}</Text>
          </View>
        </View>

        <Sezione>
          {p.partner ? (
            <Pressable
              onPress={p.partnerId ? () => router.push({ pathname: '/contatti/[id]', params: { id: String(p.partnerId) } }) : undefined}
              disabled={!p.partnerId}
              style={s.riga}
              accessibilityRole="button"
            >
              <Ionicons name="person-circle-outline" size={24} color={c.primario} />
              <Text style={[s.valore, { color: c.testo, flex: 1 }]} numberOfLines={2}>
                {p.partner}
              </Text>
              {p.partnerId ? <Ionicons name="chevron-forward" size={18} color={c.testo3} /> : null}
            </Pressable>
          ) : null}
          <Campo etichetta={t('fatturazione.conto')} valore={p.conto} />
          {p.metodo ? <Campo etichetta={t('fatturazione.metodo')} valore={p.metodo} /> : null}
          {p.causale ? <Campo etichetta={t('fatturazione.causale')} valore={p.causale} /> : null}
          {p.riferimento ? <Campo etichetta={t('fatturazione.riferimento')} valore={p.riferimento} /> : null}
        </Sezione>

        {/* Allocation (modulo FP) da cui sono usciti i soldi */}
        {p.allocazioni.length ? (
          <Sezione titolo={t('fatturazione.allocazione')}>
            {p.allocazioni.map((a) => (
              <Pressable key={a.id} onPress={() => router.push({ pathname: '/fp/allocazione/[id]', params: { id: String(a.id) } })} style={s.riga} accessibilityRole="button">
                <IconaAllocazione nome={iconaAllocazione(a.icona)} lato={32} />
                <Text style={[s.valore, { color: c.testo, flex: 1 }]} numberOfLines={2}>
                  {a.nome}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={c.testo3} />
              </Pressable>
            ))}
          </Sezione>
        ) : null}

        {/* Fatture pagate */}
        {!p.interno ? (
          <Sezione titolo={t('fatturazione.fatturePagate')}>
            {p.fatture.length ? (
              p.fatture.map((f, i) => {
                const cf = coloreStato(f.stato, c)
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => router.push({ pathname: '/fatturazione/[id]', params: { id: String(f.id) } })}
                    style={({ pressed }) => [s.rigaFattura, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { opacity: 0.6 }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="receipt-outline" size={22} color={c.primario} />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.valore, { color: c.testo }]} numberOfLines={1}>
                        {f.nome || t('fatturazione.bozza')}
                      </Text>
                      <Text style={[s.piccolo, { color: c.testo2 }]} numberOfLines={1}>
                        {[data(f.data), f.riferimento].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <Text style={[s.valore, { color: c.testo }]} numberOfLines={1}>
                        {importo(f.totale, f.valuta)}
                      </Text>
                      <View style={[s.pillolaPiccola, { backgroundColor: cf.sfondo }]}>
                        <Text style={[s.pillolaPiccolaTesto, { color: cf.testo }]} numberOfLines={1}>
                          {testoStato(f.stato)}
                        </Text>
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={c.testo3} />
                  </Pressable>
                )
              })
            ) : (
              <Text style={[s.sotto, { color: c.testo3 }]}>{t('fatturazione.nessunaFattura')}</Text>
            )}
          </Sezione>
        ) : null}

        <Sezione titolo={t('fatturazione.conversazione')}>
          <Registro server={server} modello={MODELLO_PAGAMENTO} id={p.id} versione={versione} />
        </Sezione>

        <Pulsante testo={t('fatturazione.apriInOdoo')} variante="tenue" icona="arrow-forward-circle" onPress={() => apriInOdooWeb(router, MODELLO_PAGAMENTO, p.id)} />
      </ScrollView>
    </SafeAreaView>
  )
}

function Sezione({ titolo, children }: { titolo?: string; children: ReactNode }) {
  const c = useColori()
  return (
    <View style={[s.sezione, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
      {titolo ? <Text style={[s.sezioneTitolo, { color: c.testo2 }]}>{titolo}</Text> : null}
      {children}
    </View>
  )
}

function Campo({ etichetta, valore }: { etichetta: string; valore: string }) {
  const c = useColori()
  return (
    <View style={s.campo}>
      <Text style={[s.etichetta, { color: c.testo2 }]} numberOfLines={1}>
        {etichetta}
      </Text>
      <Text style={[s.valore, { color: valore ? c.testo : c.testo3, flex: 1, textAlign: 'right' }]} numberOfLines={2} selectable>
        {valore || '—'}
      </Text>
    </View>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  problema: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  sezione: { padding: spazio.m, borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, gap: spazio.s },
  sezioneTitolo: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  testa: { alignItems: 'center', paddingVertical: spazio.l },
  freccia: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  grande: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  pillole: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  pillola: { paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center' },
  pillolaTesto: { fontSize: 13, fontWeight: '700' },
  pillolaPiccola: { paddingHorizontal: 8, height: 20, borderRadius: 10, justifyContent: 'center' },
  pillolaPiccolaTesto: { fontSize: 11, fontWeight: '700' },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, minHeight: 44 },
  rigaFattura: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, minHeight: 56, paddingVertical: spazio.xs },
  campo: { flexDirection: 'row', alignItems: 'center', gap: spazio.s, minHeight: 40 },
  etichetta: { fontSize: 15, flexShrink: 0, maxWidth: '45%' },
  valore: { fontSize: 16, fontWeight: '600' },
  sotto: { fontSize: 14 },
  piccolo: { fontSize: 13, marginTop: 1 },
})
