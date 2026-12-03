/**
 * Un Financial Planning: periodo e stato, entrate e quanto e' allocato, il
 * conto principale, le righe di allocazione (importo da cambiare con un tocco
 * quando e' «Calcolato») e la divisione del privato con le spunte «Fatto».
 * «Calcola» e «Conferma» sono i pulsanti di Odoo, con conferma. Chi non e'
 * Manager di FP vede tutto in lettura.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useState, type ReactNode } from 'react'
import { Alert, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { calcola, cambiaImporto, confermaFp, dettaglioFp, MODELLO_FP, puoModificare, segnaFatto, type DettaglioFp, type RigaAllocazione } from '../../odoo/fp'
import { apriInOdooWeb } from '../../ui/apriRecord'
import { Caricamento } from '../../ui/Caricamento'
import { data } from '../../ui/formatoCrm'
import { PillolaSaldo, PillolaStato } from '../../ui/formatoFp'
import { importo } from '../../ui/formatoVendite'
import { Foglio } from '../../ui/Foglio'
import { Pulsante } from '../../ui/Pulsante'
import { Registro } from '../../ui/Registro'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

function errore(titolo: string, e: unknown) {
  Alert.alert(titolo, e instanceof Error ? e.message : String(e))
}

function chiedi(titolo: string, testo: string, pulsante: string): Promise<boolean> {
  return new Promise((ok) =>
    Alert.alert(titolo, testo, [
      { text: t('comune.indietro'), style: 'cancel', onPress: () => ok(false) },
      { text: pulsante, onPress: () => ok(true) },
    ]),
  )
}

/** «1'234.50», «1234,5» → numero; NaN se non e' un importo. */
function leggiImporto(testo: string): number {
  const pulito = testo.replace(/['’\s]/g, '').replace(',', '.')
  return pulito ? Number(pulito) : NaN
}

export default function SchermataDettaglioFp() {
  const c = useColori()
  const router = useRouter()
  const { id: idTesto } = useLocalSearchParams<{ id: string }>()
  const id = Number(idTesto) || 0
  const { sessione } = useApp()
  const server = sessione?.server || ''

  const [fp, setFp] = useState<DettaglioFp | null>(null)
  const [problema, setProblema] = useState('')
  const [versione, setVersione] = useState(0)
  const [scrive, setScrive] = useState(false)
  const [occupato, setOccupato] = useState('')
  const [ricarica, setRicarica] = useState(false)
  /** La riga di cui si cambia l'importo. */
  const [riga, setRiga] = useState<RigaAllocazione | null>(null)
  const [testoImporto, setTestoImporto] = useState('')

  const aggiorna = useCallback(async () => {
    if (!server || !id) {
      return
    }
    try {
      const [d, w] = await Promise.all([dettaglioFp(server, id), puoModificare(server)])
      if (!d) {
        setProblema(t('fp.nonTrovato'))
        return
      }
      setFp(d)
      setScrive(w)
      setProblema('')
      setVersione((v) => v + 1)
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

  async function esegui(chiave: string, azione: () => Promise<void>) {
    setOccupato(chiave)
    try {
      await azione()
      await aggiorna()
    } catch (e) {
      errore(t('fp.nonRiuscito'), e)
    }
    setOccupato('')
  }

  async function ricalcola() {
    if (fp && (await chiedi(t('fp.calcolaDomanda'), t('fp.calcolaTesto'), t('fp.calcola')))) {
      await esegui('calcola', () => calcola(server, fp.id))
    }
  }

  async function conferma() {
    if (!fp) {
      return
    }
    if (Math.abs(fp.daAllocare) > 0.005 || fp.sovrallocato > 0.005) {
      Alert.alert(t('fp.conferma'), t('fp.confermaNonPronta'))
      return
    }
    if (await chiedi(t('fp.confermaDomanda'), t('fp.confermaTesto'), t('fp.conferma'))) {
      await esegui('conferma', () => confermaFp(server, fp.id))
    }
  }

  function apriRiga(r: RigaAllocazione) {
    setRiga(r)
    setTestoImporto(r.importo.toFixed(2))
  }

  async function salvaRiga() {
    if (!riga) {
      return
    }
    const valore = leggiImporto(testoImporto)
    if (!Number.isFinite(valore) || valore < 0) {
      Alert.alert(t('fp.nonRiuscito'), t('fp.importoNonValido'))
      return
    }
    const r = riga
    setRiga(null)
    await esegui(`riga-${r.id}`, () => cambiaImporto(server, r.id, valore))
  }

  async function spunta(voce: DettaglioFp['private'][number]) {
    if (!fp || !scrive) {
      return
    }
    // Subito sullo schermo, poi in Odoo; se non riesce torna com'era.
    setFp({ ...fp, private: fp.private.map((x) => (x.id === voce.id ? { ...x, fatto: !x.fatto } : x)) })
    try {
      await segnaFatto(server, voce.id, !voce.fatto)
    } catch (e) {
      setFp(fp)
      errore(t('fp.nonRiuscito'), e)
    }
  }

  if (!fp) {
    return (
      <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
        <Testata titolo={t('fp.titolo')} />
        {problema ? <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text> : <Caricamento style={{ marginTop: spazio.xxl }} />}
      </SafeAreaView>
    )
  }

  const v = fp.valuta
  const modificabile = scrive && fp.stato === 'calculated'
  const periodo = fp.al ? t('fp.periodo', { dal: data(fp.dal), al: data(fp.al) }) : t('fp.periodoAperto', { dal: data(fp.dal) })

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'left', 'right']}>
      <Testata titolo={t('fp.titolo')} sottotitolo={periodo} />
      <ScrollView contentContainerStyle={s.contenuto} refreshControl={<RefreshControl refreshing={ricarica} onRefresh={() => void tiraGiu()} />}>
        {/* Stato ed entrate */}
        <Sezione>
          <View style={s.pillole}>
            <PillolaStato stato={fp.stato} />
            <View style={{ flex: 1 }} />
            <Text style={[s.piccolo, { color: c.testo3 }]}>{t('fp.entrate')}</Text>
          </View>
          <Text style={[s.grande, { color: c.testo }]} numberOfLines={1} adjustsFontSizeToFit>
            {importo(fp.entrate, v)}
          </Text>
          {fp.entrateExtra ? (
            <>
              <Campo etichetta={t('fp.incassi')} valore={importo(fp.entrateIncassi, v)} />
              <Campo etichetta={fp.provenienzaExtra ? `${t('fp.extra')} (${fp.provenienzaExtra})` : t('fp.extra')} valore={importo(fp.entrateExtra, v)} />
            </>
          ) : null}
          <Campo etichetta={t('fp.allocato')} valore={importo(fp.allocato, v)} />
          <Campo etichetta={t('fp.daAllocare')} valore={importo(fp.daAllocare, v)} colore={Math.abs(fp.daAllocare) > 0.005 ? c.ambra : undefined} forte />
          {fp.sovrallocato > 0.005 ? <Campo etichetta={t('fp.sovrallocato')} valore={importo(fp.sovrallocato, v)} colore={c.rosso} forte /> : null}
        </Sezione>

        {fp.contoPrincipale ? (
          <Sezione titolo={t('fp.contoPrincipale')}>
            <Text style={[s.valore, { color: c.testo }]} numberOfLines={1}>
              {fp.contoPrincipale}
            </Text>
            <Campo etichetta={t('fp.principaleOra')} valore={importo(fp.principaleOra, v)} />
            <Campo etichetta={t('fp.principaleDopo')} valore={importo(fp.principaleDopo, v)} forte />
          </Sezione>
        ) : null}

        {/* Righe di allocazione */}
        <Sezione titolo={t('fp.allocazioni')}>
          {fp.righe.map((r, i) => {
            const tocca = modificabile && !r.residuo
            return (
              <Pressable
                key={r.id}
                onPress={tocca ? () => apriRiga(r) : r.allocazione ? () => router.push({ pathname: '/fp/allocazione/[id]', params: { id: String(r.allocazione![0]) } }) : undefined}
                style={({ pressed }) => [s.riga, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
              >
                <View style={{ flex: 1 }}>
                  <Text style={[s.rigaTitolo, { color: c.testo }]} numberOfLines={1}>
                    {r.allocazione ? r.allocazione[1] : r.regola}
                  </Text>
                  <Text style={[s.rigaTesto, { color: c.testo3 }]} numberOfLines={1}>
                    {[r.conto, r.residuo ? t('fp.residuo') : '', r.modificata ? t('fp.modificata') : r.proposto !== r.importo ? t('fp.proposto', { importo: importo(r.proposto, v) }) : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {r.allocazione ? (
                    <View style={s.saldoRiga}>
                      <Text style={[s.rigaTesto, { color: c.testo3 }]}>{t('fp.saldoEtichetta')}</Text>
                      <PillolaSaldo saldo={r.saldo} valuta={v} />
                    </View>
                  ) : null}
                </View>
                <Text style={[s.importo, { color: r.modificata ? c.primario : c.testo }]} numberOfLines={1}>
                  {importo(r.importo, v)}
                </Text>
                {tocca ? <Ionicons name="create-outline" size={18} color={c.testo3} /> : null}
              </Pressable>
            )
          })}
        </Sezione>

        {/* Divisione del privato */}
        {fp.private.length ? (
          <Sezione titolo={t('fp.private')}>
            {fp.private.map((x, i) => (
              <Pressable
                key={x.id}
                onPress={scrive ? () => void spunta(x) : undefined}
                disabled={!scrive}
                style={[s.riga, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.bordo }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: x.fatto, disabled: !scrive }}
              >
                <Ionicons name={x.fatto ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={x.fatto ? c.verde : c.testo3} />
                <Text style={[s.rigaTitolo, { color: x.fatto ? c.testo3 : c.testo, flex: 1, textDecorationLine: x.fatto ? 'line-through' : 'none' }]} numberOfLines={2}>
                  {x.nome}
                </Text>
                <Text style={[s.importo, { color: x.fatto ? c.testo3 : c.testo }]} numberOfLines={1}>
                  {importo(x.importo, v)}
                </Text>
              </Pressable>
            ))}
            {Math.abs(fp.privatoRestante) > 0.005 ? (
              <Text style={[s.rigaTesto, { color: fp.privatoRestante < 0 ? c.rosso : c.ambra }]}>{t('fp.privatoRestante', { importo: importo(fp.privatoRestante, v) })}</Text>
            ) : null}
          </Sezione>
        ) : null}

        {/* Pulsanti di Odoo */}
        {scrive ? (
          <View style={s.pulsanti}>
            {fp.stato === 'calculated' ? <Pulsante testo={t('fp.conferma')} icona="checkmark-circle" occupato={occupato === 'conferma'} onPress={() => void conferma()} /> : null}
            {fp.stato === 'draft' || fp.stato === 'calculated' ? (
              <Pulsante testo={t('fp.calcola')} variante={fp.stato === 'draft' ? 'primario' : 'tenue'} icona="calculator-outline" occupato={occupato === 'calcola'} onPress={() => void ricalcola()} />
            ) : null}
          </View>
        ) : fp.stato === 'draft' || fp.stato === 'calculated' ? (
          <Text style={[s.rigaTesto, { color: c.testo3, textAlign: 'center' }]}>{t('fp.soloLettura')}</Text>
        ) : null}

        <Sezione titolo={t('fp.conversazione')}>
          <Registro server={server} modello={MODELLO_FP} id={fp.id} versione={versione} />
        </Sezione>

        <Pulsante testo={t('fp.apriInOdoo')} variante="tenue" icona="arrow-forward-circle" onPress={() => apriInOdooWeb(router, MODELLO_FP, fp.id)} />
      </ScrollView>

      <Foglio aperto={!!riga} titolo={t('fp.importoRiga')} chiudi={() => setRiga(null)} fatto={t('comune.chiudi')}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.foglio}>
            <Text style={[s.rigaTitolo, { color: c.testo }]} numberOfLines={2}>
              {riga?.allocazione ? riga.allocazione[1] : riga?.regola}
            </Text>
            {riga ? <Text style={[s.rigaTesto, { color: c.testo3 }]}>{t('fp.proposto', { importo: importo(riga.proposto, v) })}</Text> : null}
            <TextInput
              value={testoImporto}
              onChangeText={setTestoImporto}
              keyboardType="decimal-pad"
              selectTextOnFocus
              autoFocus
              style={[s.campoImporto, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]}
              accessibilityLabel={t('fp.importoRiga')}
            />
            <Pulsante testo={t('fp.salva')} onPress={() => void salvaRiga()} />
          </View>
        </KeyboardAvoidingView>
      </Foglio>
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

function Campo({ etichetta, valore, forte, colore }: { etichetta: string; valore: string; forte?: boolean; colore?: string }) {
  const c = useColori()
  return (
    <View style={s.campo}>
      <Text style={[s.etichetta, { color: c.testo2 }]} numberOfLines={1}>
        {etichetta}
      </Text>
      <Text style={[forte ? s.valoreForte : s.valore, { color: colore || c.testo }]} numberOfLines={1}>
        {valore}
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
  pillole: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  piccolo: { fontSize: 13 },
  grande: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  campo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spazio.s, minHeight: 32 },
  etichetta: { fontSize: 15, flexShrink: 1 },
  valore: { fontSize: 16, fontWeight: '600' },
  valoreForte: { fontSize: 17, fontWeight: '800' },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingVertical: spazio.s, minHeight: 52 },
  rigaTitolo: { fontSize: 15, fontWeight: '600' },
  rigaTesto: { fontSize: 13, marginTop: 1 },
  saldoRiga: { flexDirection: 'row', alignItems: 'center', gap: spazio.xs, marginTop: 4 },
  importo: { fontSize: 15, fontWeight: '700' },
  pulsanti: { gap: spazio.s },
  foglio: { padding: spazio.l, gap: spazio.m },
  campoImporto: { borderWidth: StyleSheet.hairlineWidth, borderRadius: raggio.m, paddingHorizontal: spazio.m, minHeight: 56, fontSize: 24, fontWeight: '700' },
})
