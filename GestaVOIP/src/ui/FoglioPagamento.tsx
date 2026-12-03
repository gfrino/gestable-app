/**
 * «Registra pagamento» nativo: conto, importo, data e causale, con le proposte
 * della procedura di Odoo. Sulle fatture fornitore con un'Allocation (modulo
 * FP) il conto proposto e' quello dell'Allocation, e il saldo dell'Allocation
 * si vede subito, in rosso se non basta.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useState } from 'react'
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { t } from '../i18n'
import { PagamentoInWeb, proposteDiPagamento, registraPagamento, type Dettaglio, type ProposteDiPagamento } from '../odoo/fatturazione'
import { SceltaGiorno } from './calendario/Selettori'
import { Caricamento } from './Caricamento'
import { data as testoData } from './formatoCrm'
import { importo as testoImporto } from './formatoFatturazione'
import { Foglio } from './Foglio'
import { Pulsante } from './Pulsante'
import { raggio, spazio, useColori } from './tema'

type Props = {
  aperto: boolean
  server: string
  fattura: Dettaglio
  chiudi: () => void
  /** Pagamento registrato: la scheda si ricarica. */
  registrato: () => void
  /** Odoo chiede altro (procedura diversa): si continua in Odoo Web. */
  inWeb: () => void
}

function aData(s: string): Date {
  const [a, m, g] = s.split('-').map(Number)
  return a ? new Date(a, (m || 1) - 1, g || 1) : new Date()
}

function daData(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** «1'234.50», «1234,5», «1 234» → numero; NaN se non e' un importo. */
function leggiImporto(testo: string): number {
  const pulito = testo.replace(/['’\s]/g, '').replace(',', '.')
  return pulito ? Number(pulito) : NaN
}

export function FoglioPagamento({ aperto, server, fattura, chiudi, registrato, inWeb }: Props) {
  const c = useColori()
  const [proposte, setProposte] = useState<ProposteDiPagamento | null>(null)
  const [problema, setProblema] = useState('')
  const [conto, setConto] = useState<number | null>(null)
  const [testoImportoInput, setTestoImporto] = useState('')
  const [giorno, setGiorno] = useState(new Date())
  const [causale, setCausale] = useState('')
  const [sceltaGiorno, setSceltaGiorno] = useState(false)
  const [occupato, setOccupato] = useState(false)

  const contoAllocazione = fattura.contoAllocazione ? fattura.contoAllocazione[0] : null

  useEffect(() => {
    if (!aperto) {
      return
    }
    // Il foglio si monta a ogni apertura (vedi la scheda della fattura): lo stato riparte vuoto.
    let vivo = true
    proposteDiPagamento(server, fattura.id, contoAllocazione)
      .then((p) => {
        if (!vivo) return
        setProposte(p)
        setConto(p.conto)
        setTestoImporto(p.importo.toFixed(2))
        setGiorno(aData(p.data))
        setCausale(p.causale)
      })
      .catch((e) => {
        if (!vivo) return
        if (e instanceof PagamentoInWeb) {
          chiudi()
          inWeb()
          return
        }
        setProblema(e instanceof Error ? e.message : String(e))
      })
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aperto])

  const valore = leggiImporto(testoImportoInput)
  const importoValido = Number.isFinite(valore) && valore > 0
  const valuta = proposte?.valuta || fattura.valuta
  const saldoCorto = !!fattura.allocazione && importoValido && fattura.saldoAllocazione < valore

  async function registra() {
    if (!conto || !importoValido) {
      Alert.alert(t('fatturazione.pagamentoNonRegistrato'), t(!conto ? 'fatturazione.scegliConto' : 'fatturazione.importoNonValido'))
      return
    }
    setOccupato(true)
    try {
      await registraPagamento(server, fattura.id, {
        conto,
        importo: valore,
        data: daData(giorno),
        causale,
      })
      setOccupato(false)
      chiudi()
      registrato()
    } catch (e) {
      setOccupato(false)
      if (e instanceof PagamentoInWeb) {
        chiudi()
        inWeb()
        return
      }
      Alert.alert(t('fatturazione.pagamentoNonRegistrato'), e instanceof Error ? e.message : String(e))
    }
  }

  const campo = [s.campo, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]

  return (
    <Foglio aperto={aperto} titolo={t('fatturazione.registraPagamento')} chiudi={chiudi} fatto={t('comune.chiudi')}>
      {!proposte ? (
        problema ? (
          <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text>
        ) : (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        )
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.contenuto} keyboardShouldPersistTaps="handled">
            {fattura.allocazione ? (
              <View
                style={[
                  s.allocazione,
                  {
                    backgroundColor: saldoCorto ? c.rossoTenue : c.primarioTenue,
                  },
                ]}
              >
                <Ionicons name="wallet-outline" size={22} color={saldoCorto ? c.rosso : c.primario} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.allocazioneNome, { color: c.testo }]} numberOfLines={2}>
                    {fattura.allocazione[1]}
                  </Text>
                  <Text style={[s.allocazioneSaldo, { color: saldoCorto ? c.rosso : c.testo2 }]}>
                    {t('fatturazione.saldoAllocazione', {
                      importo: testoImporto(fattura.saldoAllocazione, valuta),
                    })}
                  </Text>
                  {saldoCorto ? <Text style={[s.allocazioneSaldo, { color: c.rosso }]}>{t('fatturazione.saldoNonBasta')}</Text> : null}
                </View>
              </View>
            ) : null}

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('fatturazione.importo')}</Text>
            <View style={s.importoRiga}>
              <TextInput
                value={testoImportoInput}
                onChangeText={setTestoImporto}
                keyboardType="decimal-pad"
                selectTextOnFocus
                style={[...campo, s.importo, { flex: 1 }]}
                accessibilityLabel={t('fatturazione.importo')}
              />
              <Text style={[s.valuta, { color: c.testo2 }]}>{valuta}</Text>
            </View>
            {importoValido && valore < proposte.importo - 0.005 ? (
              <Text style={[s.nota, { color: c.testo2 }]}>
                {t('fatturazione.pagamentoParziale', {
                  importo: testoImporto(proposte.importo - valore, valuta),
                })}
              </Text>
            ) : null}

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('fatturazione.dataPagamento')}</Text>
            <Pressable onPress={() => setSceltaGiorno(true)} style={[...campo, s.scelta]} accessibilityRole="button">
              <Text style={[s.sceltaTesto, { color: c.testo }]}>{testoData(daData(giorno))}</Text>
              <Ionicons name="calendar-outline" size={20} color={c.testo2} />
            </Pressable>

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('fatturazione.contoPagamento')}</Text>
            <View style={[s.conti, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
              {proposte.conti.map((x, i) => {
                const scelto = x.id === conto
                return (
                  <Pressable
                    key={x.id}
                    onPress={() => setConto(x.id)}
                    style={({ pressed }) => [
                      s.conto,
                      i > 0 && {
                        borderTopWidth: StyleSheet.hairlineWidth,
                        borderTopColor: c.bordo,
                      },
                      pressed && { backgroundColor: c.superficie2 },
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: scelto }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[s.contoNome, { color: c.testo }]} numberOfLines={1}>
                        {x.nome}
                      </Text>
                      {x.id === contoAllocazione ? (
                        <Text style={[s.contoNota, { color: c.primario }]} numberOfLines={1}>
                          {t('fatturazione.contoDellAllocazione')}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name={scelto ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={scelto ? c.primario : c.testo3} />
                  </Pressable>
                )
              })}
            </View>

            <Text style={[s.etichetta, { color: c.testo2 }]}>{t('fatturazione.causale')}</Text>
            <TextInput value={causale} onChangeText={setCausale} style={campo} accessibilityLabel={t('fatturazione.causale')} />

            <View style={{ height: spazio.s }} />
            <Pulsante testo={t('fatturazione.registraPagamento')} occupato={occupato} onPress={() => void registra()} />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <SceltaGiorno
        aperto={sceltaGiorno}
        titolo={t('fatturazione.dataPagamento')}
        valore={giorno}
        chiudi={() => setSceltaGiorno(false)}
        scegli={(d) => {
          setGiorno(d)
          setSceltaGiorno(false)
        }}
      />
    </Foglio>
  )
}

const s = StyleSheet.create({
  contenuto: {
    padding: spazio.l,
    paddingBottom: spazio.xxl * 2,
    gap: spazio.s,
  },
  problema: {
    fontSize: 15,
    textAlign: 'center',
    marginTop: spazio.xl,
    paddingHorizontal: spazio.xl,
  },
  allocazione: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spazio.m,
    padding: spazio.m,
    borderRadius: raggio.l,
    marginBottom: spazio.s,
  },
  allocazioneNome: { fontSize: 16, fontWeight: '700' },
  allocazioneSaldo: { fontSize: 14, marginTop: 2 },
  etichetta: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: spazio.s,
  },
  campo: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: raggio.m,
    paddingHorizontal: spazio.m,
    minHeight: 48,
    fontSize: 16,
  },
  importoRiga: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  importo: { fontSize: 22, fontWeight: '700' },
  valuta: { fontSize: 16, fontWeight: '600' },
  nota: { fontSize: 13 },
  scelta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sceltaTesto: { fontSize: 16 },
  conti: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: raggio.m,
    overflow: 'hidden',
  },
  conto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spazio.m,
    paddingHorizontal: spazio.m,
    minHeight: 52,
    paddingVertical: spazio.xs,
  },
  contoNome: { fontSize: 16, fontWeight: '600' },
  contoNota: { fontSize: 12, fontWeight: '700', marginTop: 1 },
})
