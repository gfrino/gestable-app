/**
 * FP - Financial Planning: il cruscotto di Odoo sul telefono. In alto saldo
 * dei conti, da allocare e da pagare; poi gli ultimi FP, ogni conto con le sue
 * allocation (saldo in una pillola colorata) e i prossimi pagamenti. L'ultima
 * copia si mostra subito all'apertura, poi si aggiorna da Odoo.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { cruscotto, iconaAllocazione, type Cruscotto } from '../../odoo/fp'
import { Caricamento } from '../../ui/Caricamento'
import { data } from '../../ui/formatoCrm'
import { IconaAllocazione, PillolaSaldo, PillolaStato } from '../../ui/formatoFp'
import { importo } from '../../ui/formatoVendite'
import { StatoVuoto } from '../../ui/StatoVuoto'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

const CHIAVE = 'fp-cruscotto'

function oggi(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function SchermataFp() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0
  const [dati, setDati] = useState<Cruscotto | null>(() => leggi<Cruscotto>(server, uid, CHIAVE))
  const [errore, setErrore] = useState('')
  const [ricarica, setRicarica] = useState(false)

  const aggiorna = useCallback(async () => {
    if (!server) {
      return
    }
    try {
      const d = await cruscotto(server)
      setDati(d)
      scrivi(server, uid, CHIAVE, d)
      setErrore('')
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e))
    }
  }, [server, uid])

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

  const v = dati?.valuta || ''
  const scheda = [s.scheda, { backgroundColor: c.superficie, borderColor: c.bordo }]

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('fp.titolo')} sottotitolo={dati?.azienda || undefined} />
      {!dati ? (
        errore ? (
          <Text style={[s.problema, { color: c.rosso }]}>{errore}</Text>
        ) : (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        )
      ) : (
        <ScrollView contentContainerStyle={s.contenuto} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} />}>
          {errore ? <Text style={[s.avviso, { color: c.rosso }]}>{errore}</Text> : null}

          {/* I tre numeri del cruscotto di Odoo */}
          <View style={[...scheda, s.saldo]}>
            <Text style={[s.kpiTitolo, { color: c.testo2 }]}>{t('fp.saldoConti')}</Text>
            <Text style={[s.grande, { color: dati.kpi.cash < 0 ? c.rosso : c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
              {importo(dati.kpi.cash, v)}
            </Text>
            <Text style={[s.nota, { color: c.testo3 }]} numberOfLines={2}>
              {[t('fp.saldoContiNota'), dati.kpi.overdraft ? t('fp.fido', { importo: importo(dati.kpi.overdraft, v) }) : ''].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <View style={s.kpi}>
            <Pressable
              onPress={dati.ultimi[0] ? () => router.push({ pathname: '/fp/[id]', params: { id: String(dati.ultimi[0].id) } }) : undefined}
              style={({ pressed }) => [...scheda, s.kpiScheda, pressed && { backgroundColor: c.superficie2 }]}
              accessibilityRole="button"
            >
              <Text style={[s.kpiTitolo, { color: c.testo2 }]} numberOfLines={1}>
                {t('fp.daAllocare')}
              </Text>
              <Text style={[s.kpiValore, { color: dati.kpi.unassigned > 0 ? c.ambra : c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
                {importo(dati.kpi.unassigned, v)}
              </Text>
              <Text style={[s.nota, { color: c.testo3 }]} numberOfLines={2}>
                {t('fp.daAllocareNota')}
              </Text>
            </Pressable>
            <View style={[...scheda, s.kpiScheda]}>
              <Text style={[s.kpiTitolo, { color: c.testo2 }]} numberOfLines={1}>
                {t('fp.daPagare')}
              </Text>
              <Text style={[s.kpiValore, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
                {importo(dati.kpi.committed, v)}
              </Text>
              <Text style={[s.nota, { color: c.testo3 }]} numberOfLines={2}>
                {t('fp.daPagareNota')}
              </Text>
            </View>
          </View>

          {/* Ultimi FP */}
          {dati.ultimi.length ? (
            <>
              <View style={s.titoloRiga}>
                <Text style={[s.sezione, { color: c.testo2 }]}>{t('fp.ultimi')}</Text>
                <Pressable onPress={() => router.push('/fp/elenco')} hitSlop={10} accessibilityRole="button">
                  <Text style={[s.link, { color: c.primario }]}>{t('fp.tutti')}</Text>
                </Pressable>
              </View>
              <View style={scheda}>
                {dati.ultimi.map((p, i) => (
                  <Pressable
                    key={p.id}
                    onPress={() => router.push({ pathname: '/fp/[id]', params: { id: String(p.id) } })}
                    style={({ pressed }) => [s.riga, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { backgroundColor: c.superficie2 }]}
                    accessibilityRole="button"
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[s.rigaTitolo, { color: c.testo }]} numberOfLines={1}>
                        {p.name.replace(/^FP\s*/, '')}
                      </Text>
                      <Text style={[s.rigaTesto, { color: p.unallocated ? c.ambra : c.testo2 }]} numberOfLines={1}>
                        {p.unallocated ? `${t('fp.daAllocare')} ${importo(p.unallocated, v)}` : `${t('fp.entrate')} ${importo(p.income, v)}`}
                      </Text>
                    </View>
                    <PillolaStato stato={p.state} />
                    <Ionicons name="chevron-forward" size={18} color={c.testo3} />
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {/* Conti e allocation */}
          <Text style={[s.sezione, { color: c.testo2 }]}>{t('fp.conti')}</Text>
          {dati.senzaConto.length ? <Text style={[s.avviso, { color: c.ambra }]}>{t('fp.senzaConto', { nomi: dati.senzaConto.join(', ') })}</Text> : null}
          {!dati.conti.length ? <StatoVuoto icona="wallet-outline" titolo={t('fp.vuoto')} testo={t('fp.vuotoTesto')} /> : null}
          {dati.conti.map((b) => (
            <View key={b.id} style={scheda}>
              <View style={s.conto}>
                <View style={{ flex: 1 }}>
                  <View style={s.contoNome}>
                    <Text style={[s.rigaTitolo, { color: c.testo, flexShrink: 1 }]} numberOfLines={1}>
                      {b.name}
                    </Text>
                    {b.private ? (
                      <View style={[s.etichetta, { backgroundColor: c.superficie2 }]}>
                        <Text style={[s.etichettaTesto, { color: c.testo2 }]}>{t('fp.privato')}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[s.rigaTesto, { color: c.testo2 }]} numberOfLines={1}>
                    {[t('fp.allocationConto', { importo: importo(b.set_aside_total, v) }), b.unassigned ? `${t('fp.daAllocare')} ${importo(b.unassigned, v)}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <Text style={[s.contoSaldo, { color: b.balance < 0 ? c.rosso : c.testo }]} numberOfLines={1}>
                  {importo(b.balance, v)}
                </Text>
              </View>
              <Text style={[s.controllo, { color: b.reading_date ? (b.reading_difference ? c.rosso : c.testo3) : c.ambra }]} numberOfLines={2}>
                {b.reading_date
                  ? b.reading_difference
                    ? t('fp.differenza', { importo: importo(b.reading_difference, v) })
                    : t('fp.controllato', { data: data(b.reading_date) })
                  : t('fp.maiControllato')}
                {b.overdraft ? ` · ${t('fp.fido', { importo: importo(b.overdraft, v) })}` : ''}
                {b.overdraft_expired ? ` · ${t('fp.fidoScaduto')}` : ''}
              </Text>
              {b.lines.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => router.push({ pathname: '/fp/allocazione/[id]', params: { id: String(a.id) } })}
                  style={({ pressed }) => [s.allocazione, { borderTopColor: c.bordo }, pressed && { backgroundColor: c.superficie2 }]}
                  accessibilityRole="button"
                >
                  <IconaAllocazione nome={iconaAllocazione(a.icon)} privata={a.private} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.allocazioneNome, { color: c.testo }]} numberOfLines={1}>
                      {a.name}
                    </Text>
                    {a.committed || a.next_due ? (
                      <Text style={[s.rigaTesto, { color: a.next_due && a.next_due < oggi() ? c.rosso : c.testo3 }]} numberOfLines={1}>
                        {[a.committed ? t('fp.impegnato', { importo: importo(a.committed, v) }) : '', a.next_due ? t('fp.prossimo', { data: data(a.next_due) }) : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <PillolaSaldo saldo={a.available} impegnato={a.committed} valuta={v} />
                </Pressable>
              ))}
            </View>
          ))}

          {/* Prossimi pagamenti */}
          {dati.impegni.length ? (
            <>
              <Text style={[s.sezione, { color: c.testo2 }]}>{t('fp.impegni')}</Text>
              <View style={scheda}>
                {dati.impegni.map((x, i) => {
                  const scaduto = !!x.date_due && x.date_due < oggi()
                  return (
                    <Pressable
                      key={x.id}
                      onPress={() => router.push({ pathname: '/fatturazione/[id]', params: { id: String(x.id) } })}
                      style={({ pressed }) => [s.riga, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { backgroundColor: c.superficie2 }]}
                      accessibilityRole="button"
                    >
                      <IconaAllocazione nome={x.has_set_aside ? iconaAllocazione(x.icon) : 'alert-circle-outline'} lato={32} />
                      <View style={{ flex: 1 }}>
                        <Text style={[s.rigaTitolo, { color: c.testo }]} numberOfLines={1}>
                          {x.partner || x.name}
                        </Text>
                        <Text style={[s.rigaTesto, { color: x.has_set_aside ? c.testo2 : c.ambra }]} numberOfLines={1}>
                          {[x.name, x.has_set_aside ? x.set_aside : t('fp.senzaAllocation')].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <View style={s.destra}>
                        <Text style={[s.importoRiga, { color: c.testo }]} numberOfLines={1}>
                          {importo(x.amount, v)}
                        </Text>
                        {x.date_due ? <Text style={[s.rigaTesto, { color: scaduto ? c.rosso : c.testo3 }]}>{data(x.date_due)}</Text> : null}
                      </View>
                    </Pressable>
                  )
                })}
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { padding: spazio.l, paddingBottom: spazio.xxl * 2, gap: spazio.m },
  problema: { fontSize: 15, textAlign: 'center', marginTop: spazio.xl, paddingHorizontal: spazio.xl },
  avviso: { fontSize: 14 },
  scheda: { borderRadius: raggio.l, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  saldo: { padding: spazio.l, gap: 2 },
  grande: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  kpi: { flexDirection: 'row', gap: spazio.m },
  kpiScheda: { flex: 1, padding: spazio.m, gap: 2 },
  kpiTitolo: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  kpiValore: { fontSize: 20, fontWeight: '800' },
  nota: { fontSize: 12, lineHeight: 16 },
  titoloRiga: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sezione: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: spazio.s },
  link: { fontSize: 15, fontWeight: '600' },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, paddingVertical: spazio.s, minHeight: 56 },
  rigaTitolo: { fontSize: 16, fontWeight: '600' },
  rigaTesto: { fontSize: 13, marginTop: 1 },
  conto: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, paddingTop: spazio.m },
  contoNome: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  contoSaldo: { fontSize: 18, fontWeight: '800' },
  controllo: { fontSize: 12, paddingHorizontal: spazio.m, paddingTop: 4, paddingBottom: spazio.s },
  etichetta: { paddingHorizontal: 8, height: 20, borderRadius: 10, justifyContent: 'center' },
  etichettaTesto: { fontSize: 11, fontWeight: '700' },
  allocazione: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.m, paddingVertical: spazio.s, minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth },
  allocazioneNome: { fontSize: 15, fontWeight: '600' },
  destra: { alignItems: 'flex-end' },
  importoRiga: { fontSize: 15, fontWeight: '700' },
})
