/**
 * Gli allegati scelti con il «+» della chat e non ancora inviati: file (che
 * stanno nella pagina di PannelloAllegati), la posizione e i contatti di Odoo.
 */

import { useRef, useState } from 'react'
import { Alert, Keyboard, Linking, PermissionsAndroid, Platform } from 'react-native'
import { t } from '../../i18n'
import type { ComandoAllegati, EventoAllegati } from './pagina'

export const MASSIMO_MB = 50
export const MASSIMO_FILE = 10

export type Scelto = { chiave: string; nome: string } & (
  | { genere: 'file'; id: number; tipo: string; peso: number; anteprima: string }
  | { genere: 'contatto'; vcard: string }
  | { genere: 'posizione'; lat: number; lng: number }
)

type Lettura = { id: number; pezzi: string[]; ok: (dati: string) => void; no: (e: Error) => void; timer: ReturnType<typeof setTimeout> }

/** Se la pagina smette di mandare pezzi (il telefono l'ha fermata) non si aspetta per sempre. */
const ATTESA_PEZZO_MS = 30_000

export function useAllegati() {
  const [aperto, setAperto] = useState(false)
  // La pagina si monta al primo «+» e resta: tiene lei i file fino all'invio.
  const [montato, setMontato] = useState(false)
  const [scelti, setScelti] = useState<Scelto[]>([])
  const [attesa, setAttesa] = useState<'' | 'file' | 'posizione'>('')
  const [giro, setGiro] = useState(0)
  const pagina = useRef<((c: ComandoAllegati) => void) | null>(null)
  const lettura = useRef<Lettura | null>(null)
  const contatti = useRef(0)

  function pronta(comanda: (c: ComandoAllegati) => void) {
    pagina.current = comanda
  }

  function apri() {
    Keyboard.dismiss()
    setMontato(true)
    setAperto(true)
  }

  function togli(x: Scelto) {
    if (x.genere === 'file') {
      pagina.current?.({ fai: 'togli', id: x.id })
    }
    setScelti((v) => v.filter((y) => y.chiave !== x.chiave))
  }

  function aggiungiContatto(nome: string, vcard: string) {
    setScelti((v) => [...v, { chiave: `c${++contatti.current}`, genere: 'contatto', nome, vcard }])
    setAperto(false)
  }

  /** Il contenuto di un file scelto, in base64. */
  function leggi(x: Scelto & { genere: 'file' }): Promise<string> {
    return new Promise((ok, no) => {
      const errore = () => no(new Error(t('lavoro.allegati.nonLetto', { nome: x.nome })))
      if (!pagina.current) {
        errore()
        return
      }
      lettura.current = { id: x.id, pezzi: [], ok, no: errore, timer: setTimeout(errore, ATTESA_PEZZO_MS) }
      pagina.current({ fai: 'leggi', id: x.id })
    })
  }

  function finisci(): Lettura | null {
    const l = lettura.current
    lettura.current = null
    if (l) {
      clearTimeout(l.timer)
    }
    return l
  }

  /**
   * Android da' la posizione esatta solo se si chiede insieme a quella
   * approssimativa: la pagina da sola chiede la prima, e viene rifiutata.
   */
  async function permessoPosizione() {
    const { ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION } = PermissionsAndroid.PERMISSIONS
    const esito = await PermissionsAndroid.requestMultiple([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION]).catch(() => null)
    if (esito?.[ACCESS_FINE_LOCATION] === 'granted') {
      pagina.current?.({ fai: 'posizione' })
    } else {
      evento({ ev: 'errorePosizione', codice: 1 })
    }
  }

  function evento(e: EventoAllegati) {
    const l = lettura.current
    if (e.ev === 'pezzo') {
      if (l?.id !== e.id) {
        return
      }
      l.pezzi.push(e.dati)
      clearTimeout(l.timer)
      if (e.ultimo) {
        finisci()
        l.ok(l.pezzi.join(''))
      } else {
        l.timer = setTimeout(() => finisci()?.no(new Error()), ATTESA_PEZZO_MS)
      }
    } else if (e.ev === 'erroreFile') {
      if (l?.id === e.id) {
        finisci()?.no(new Error(e.motivo))
      }
    } else if (e.ev === 'prepara') {
      setAttesa('file')
    } else if (e.ev === 'scelti') {
      setAttesa('')
      if (e.file.length) {
        setScelti((v) => [...v, ...e.file.map((f) => ({ ...f, chiave: `f${f.id}`, genere: 'file' as const }))])
        setAperto(false)
      }
      const avvisi = [
        e.troppoGrandi.length ? t('lavoro.allegati.troppoGrandi', { mb: MASSIMO_MB, nomi: e.troppoGrandi.join(', ') }) : '',
        ...e.nonLetti.map((nome) => t('lavoro.allegati.nonLetto', { nome })),
        e.troppi ? t('lavoro.allegati.troppi', { n: MASSIMO_FILE }) : '',
      ].filter(Boolean)
      if (avvisi.length) {
        Alert.alert(t('lavoro.allegati.titolo'), avvisi.join('\n\n'))
      }
    } else if (e.ev === 'cercaPosizione') {
      setAttesa('posizione')
      if (Platform.OS === 'android') {
        void permessoPosizione()
      }
    } else if (e.ev === 'posizione') {
      setAttesa('')
      // Una sola posizione: quella nuova prende il posto di quella di prima.
      setScelti((v) => [
        ...v.filter((y) => y.genere !== 'posizione'),
        { chiave: 'posizione', genere: 'posizione', nome: t('lavoro.allegati.miaPosizione'), lat: e.lat, lng: e.lng },
      ])
      setAperto(false)
    } else if (e.ev === 'errorePosizione') {
      setAttesa('')
      if (e.codice === 1) {
        Alert.alert(t('lavoro.allegati.posizione'), t('lavoro.allegati.permessoPosizione'), [
          { text: t('comune.annulla'), style: 'cancel' },
          { text: t('lavoro.vocale.impostazioni'), onPress: () => void Linking.openSettings() },
        ])
      } else {
        Alert.alert(t('lavoro.allegati.posizione'), t('lavoro.allegati.senzaPosizione'))
      }
    }
  }

  /** Il telefono ha chiuso la pagina per liberare memoria: i file scelti sono persi, il resto no. */
  function riavviata() {
    pagina.current = null
    finisci()?.no(new Error())
    setAttesa('')
    setGiro((n) => n + 1)
    if (scelti.some((x) => x.genere === 'file')) {
      setScelti((v) => v.filter((x) => x.genere !== 'file'))
      Alert.alert(t('lavoro.allegati.titolo'), t('lavoro.allegati.persi'))
    }
  }

  return { aperto, montato, scelti, attesa, giro, pronta, apri, chiudi: () => setAperto(false), togli, aggiungiContatto, leggi, evento, riavviata }
}
