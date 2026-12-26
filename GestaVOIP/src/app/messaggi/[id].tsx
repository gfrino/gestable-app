/**
 * Una chat o un canale di Discuss: bolle, invio, segnata letta all'apertura.
 * Le spunte dei miei messaggi come WhatsApp (una grigia inviato, due grigie
 * arrivato, due verdi letto) e, nelle chat a due, il tasto per chiamare.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import * as Haptics from 'expo-haptics'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  Clipboard,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { File, Paths } from 'expo-file-system'
import { PannelloAllegati } from '../../ui/allegati/PannelloAllegati'
import { StrisciaAllegati } from '../../ui/allegati/StrisciaAllegati'
import { useAllegati } from '../../ui/allegati/useAllegati'
import { BarraRisposta, Citazione, riassunto } from '../../ui/chat/Citazione'
import { FotoBolla, useLarghezzaFoto } from '../../ui/chat/FotoBolla'
import { MotoreAnteprima, type Fotografa } from '../../ui/chat/MotoreAnteprima'
import { VideoBolla } from '../../ui/chat/VideoBolla'
import { MenuMessaggio } from '../../ui/chat/MenuMessaggio'
import { ScorriPerRispondere } from '../../ui/chat/ScorriPerRispondere'
import { SchedaLink, TestoMessaggio } from '../../ui/chat/TestoMessaggio'
import { anteprime, type Anteprima } from '../../odoo/anteprime'
import { haLink, pezziDaHtml, type Pezzo } from '../../odoo/collegamenti'
import { apriRecord } from '../../ui/apriRecord'
import { apriMappa } from '../../ui/mappa'
import { SceltaRicerca, type Opzione } from '../../ui/SceltaRicerca'
import { Foglio } from '../../ui/Foglio'
import { FotoZoom } from '../../ui/FotoZoom'
import { BarraRegistrazione, type Registrazione } from '../../ui/vocale/BarraRegistrazione'
import { BollaVocale, type Ascolto } from '../../ui/vocale/BollaVocale'
import { MotoreVocale, type Motore } from '../../ui/vocale/MotoreVocale'
import type { ComandoMotore, EventoMotore } from '../../ui/vocale/pagina'
import { loc, t } from '../../i18n'
import { cercaContatti, type Contatto } from '../../odoo/contatti'
import { base64DaTesto, vcardDi } from '../../odoo/vcard'
import {
  adesso,
  allargaFinestra,
  altroNellaChat,
  caricaFile,
  caricaVocale,
  coloreAccount,
  finestraIntorno,
  htmlPosizione,
  infoWhatsapp,
  inviaChat,
  letture,
  messaggiChat,
  nomeWhatsapp,
  numeroDelPartner,
  segnaLetta,
  statoWhatsapp,
  unisciUltimi,
  type Finestra,
  type InfoWhatsapp,
  type Letture,
  type AllegatoChat,
  type MessaggioChat,
  urlFileAllegato,
  urlImmagineAllegato,
} from '../../odoo/lavoro'
import { PillolaAccount, VERDE_WHATSAPP } from '../../ui/BadgeWhatsapp'
import { conTelefono } from '../../odoo/sessione'
import { chiamaNumero } from '../../ui/chiama'
import { AURORA, AURORA_CHIARA } from '../../ui/odooIniettato'
import { colleghi } from '../../voip/api'
import { segnalaErrore } from '../../ui/crash'
import { quandoArriva, segnaChatAperta } from '../../notifiche/push'
import { togliNotificheChat } from '../../notifiche/lette'
import { ErroreOdoo } from '../../odoo/client'
import { htmlDaTesto, oraBreve, posizioneDaHtml, testoDaHtml } from '../../odoo/testo'
import type { VoceMenu } from '../../ui/MenuAzioni'
import { useMenu } from '../../ui/MenuLaterale'
import { Testata } from '../../ui/Testata'
import { spazio, useColori } from '../../ui/tema'
import { useApp, useTelefono } from '../../voip/Contesto'
import { Caricamento } from '../../ui/Caricamento'

function giorno(d: Date | null): string {
  if (!d) {
    return ''
  }
  const oggi = new Date()
  const stesso = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (stesso(d, oggi)) {
    return t('lavoro.oggi')
  }
  const ieri = new Date(oggi.getTime() - 86_400_000)
  if (stesso(d, ieri)) {
    return t('lavoro.ieri')
  }
  return d.toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function Conversazione() {
  const c = useColori()
  const router = useRouter()
  // `messaggio`: dalla ricerca, la chat si apre su quel messaggio.
  const { id, nome, tipo, messaggio } = useLocalSearchParams<{ id: string; nome?: string; tipo?: string; messaggio?: string }>()
  const canale = Number(id)
  const cercato = Number(messaggio) || 0
  const { sessione } = useApp()
  const { aggiorna } = useMenu()
  const [messaggi, setMessaggi] = useState<MessaggioChat[] | null>(null)
  const [testo, setTesto] = useState('')
  const [invio, setInvio] = useState(false)
  // Il pezzo di chat mostrato quando il messaggio cercato non e' tra gli
  // ultimi; null: gli ultimi messaggi; undefined: ancora da stabilire.
  const [finestra, setFinestra] = useState<Finestra | null | undefined>(cercato ? undefined : null)
  const finestraOra = useRef(finestra)
  const allargando = useRef(false)
  const [allarga, setAllarga] = useState(false)
  // Il messaggio piu' vecchio della chat, quando si e' arrivati in cima: prima non c'e' altro.
  const primo = useRef(0)
  const centrato = useRef(false)
  const [evidenza, setEvidenza] = useState(cercato)
  // Il messaggio da portare al centro: quello della ricerca o quello citato che si e' toccato.
  const [bersaglio, setBersaglio] = useState(cercato)
  const spegni = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Il messaggio a cui si risponde, quello con il menu aperto e le anteprime dei link.
  const [risposta, setRisposta] = useState<MessaggioChat | null>(null)
  const [menu, setMenu] = useState<{ aperto: boolean; y: number; mio: boolean; testo: string; voci: VoceMenu[] } | null>(null)
  const [schede, setSchede] = useState<Map<number, Anteprima>>(new Map())
  const campo = useRef<TextInput>(null)
  const ultimoLetto = useRef(0)
  // Dopo il primo caricamento un aggiornamento fallito non apre avvisi: si
  // riprova da soli e, se manca la rete per piu' giri, lo dice una riga sopra il campo.
  const caricato = useRef(false)
  const guasti = useRef(0)
  const [senzaRete, setSenzaRete] = useState(false)
  const scuro = useColorScheme() === 'dark'
  // WhatsApp: si legge da Odoo (una notifica o un record possono aprire la chat con un altro tipo).
  const [wa, setWa] = useState<InfoWhatsapp | null>(null)
  const conSpunte = tipo === 'chat' || tipo === 'group' || !!wa
  const [letto, setLetto] = useState<Letture>({ visto: 0, ricevuto: 0 })
  const [nonPartiti, setNonPartiti] = useState<Set<number>>(new Set())
  // Chat a due: chi chiamare (interno del collega o il suo numero).
  const [chiamata, setChiamata] = useState<{ numero: string; nome: string } | null>(null)
  // Chat a due: il contatto di Odoo dall'altra parte.
  const [contatto, setContatto] = useState<number | null>(null)
  // Foto aperta a schermo intero, o file (PDF, video) aperto in un foglio.
  const [foto, setFoto] = useState<AllegatoChat | null>(null)
  const [file, setFile] = useState<AllegatoChat | null>(null)
  // Un video si scarica prima sul telefono: il lettore di iOS non usa la sessione di Odoo della WebView.
  const [locale, setLocale] = useState('')
  // Video: la pagina invisibile che ne ricava la prima immagine si monta al primo che serve.
  const [conAnteprime, setConAnteprime] = useState(false)
  const fotografo = useRef<Fotografa | null>(null)
  const aspettano = useRef<((f: Fotografa) => void)[]>([])
  const collegaFotografo = useCallback((f: Fotografa | null) => {
    fotografo.current = f
    if (f) {
      aspettano.current.splice(0).forEach((va) => va(f))
    }
  }, [])
  const motoreAnteprime = useCallback(
    () =>
      new Promise<Fotografa>((va) => {
        if (fotografo.current) {
          va(fotografo.current)
        } else {
          aspettano.current.push(va)
          setConAnteprime(true)
        }
      }),
    [],
  )
  // Vocali: il motore (una pagina invisibile) si monta al primo ascolto o alla prima registrazione.
  const [conMotore, setConMotore] = useState(false)
  const motore = useRef<Motore>(null)
  const inAttesa = useRef<ComandoMotore[]>([])
  const [ascolto, setAscolto] = useState<Ascolto | null>(null)
  const richiesto = useRef(0)
  const [velocita, setVelocita] = useState(1)
  const [reg, setReg] = useState<Registrazione | null>(null)
  // «Invia» toccato mentre registra: parte appena la registrazione e' conclusa.
  const daInviare = useRef(false)
  // «+»: file, posizione e contatti scelti e non ancora inviati.
  const allegati = useAllegati()
  const [scegliContatto, setScegliContatto] = useState(false)
  const trovati = useRef<Contatto[]>([])
  // Quelli gia' su Odoo: se l'invio non riesce, riprovando non si caricano di nuovo.
  const caricati = useRef(new Map<string, number>())
  const inChiamata = !!useTelefono().chiamata
  const lista = useRef<FlatList<MessaggioChat>>(null)
  const larghezzaFoto = useLarghezzaFoto()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  const chiudiFoto = useCallback(() => setFoto(null), [])

  async function apriFile(a: AllegatoChat) {
    setLocale('')
    setFile(a)
    if (!a.tipo.startsWith('video/')) {
      return
    }
    try {
      setLocale(await scarica(server, a, `video-${a.id}.${estensioneVideo(a)}`))
    } catch (e) {
      setFile(null)
      segnalaErrore(e, 'chat: video')
      Alert.alert(t('lavoro.chat.file'), t('lavoro.chat.videoNonApre'))
    }
  }

  /** Le anteprime dei link di questi messaggi, aggiunte a quelle gia' lette. */
  const leggiSchede = useCallback(
    (m: MessaggioChat[]) => {
      const conLink = m.filter((x) => haLink(x.testo) && !posizioneDaHtml(x.testo))
      if (conLink.length) {
        void anteprime(server, canale, conLink).then((a) => setSchede((x) => new Map([...x, ...a])))
      }
    },
    [server, canale],
  )

  const carica = useCallback(async () => {
    if (!server || !canale || finestra === undefined) {
      return
    }
    try {
      const m = await messaggiChat(server, uid, canale, finestra)
      let l: Letture | null = null
      if (wa) {
        const st = await statoWhatsapp(server, m.filter((x) => x.mio).map((x) => x.id))
        l = st
        // Quelli piu' vecchi, caricati scorrendo in su, tengono il loro segno.
        const daQui = m[0]?.id || 0
        setNonPartiti((x) => new Set([...[...x].filter((id) => id < daQui), ...st.errori]))
      } else if (conSpunte) {
        l = await letture(server, uid, canale).catch(() => null)
      }
      // Nel frattempo si e' passati a un altro pezzo di chat: questa risposta e' vecchia.
      if (finestraOra.current !== finestra) {
        return
      }
      setMessaggi((x) => (finestra ? m : unisciUltimi(x, m)))
      leggiSchede(m)
      caricato.current = true
      guasti.current = 0
      setSenzaRete(false)
      if (l) {
        setLetto(l)
      }
      const ultimo = m[m.length - 1]?.id || 0
      // In mezzo alla chat non si segna letto niente: i messaggi dopo non si sono visti.
      if (ultimo && ultimo !== ultimoLetto.current && !finestra?.a) {
        ultimoLetto.current = ultimo
        segnaLetta(server, canale, ultimo)
          .then(aggiorna)
          .catch(() => undefined)
        togliNotificheChat(canale, ultimo).catch(() => undefined)
      }
    } catch (e) {
      segnalaErrore(new Error(dettaglio(e)), 'chat: aggiornamento')
      if (!caricato.current) {
        Alert.alert(t('lavoro.messaggi.titolo'), e instanceof Error ? e.message : String(e))
      } else if (++guasti.current >= 2) {
        setSenzaRete(true)
      }
    }
  }, [server, uid, canale, aggiorna, conSpunte, wa, finestra, leggiSchede])

  const mostra = useCallback((f: Finestra | null) => {
    finestraOra.current = f
    setFinestra(f)
  }, [])

  // Dalla ricerca: il pezzo di chat attorno al messaggio trovato.
  useEffect(() => {
    if (!cercato || !server || !canale) {
      return
    }
    let valido = true
    finestraIntorno(server, canale, cercato)
      .catch(() => null)
      .then((f) => {
        if (valido) {
          mostra(f)
        }
      })
    return () => {
      valido = false
    }
  }, [cercato, server, canale, mostra])

  /** Altri messaggi, prima o dopo il pezzo mostrato. */
  async function altri(verso: 'prima' | 'dopo') {
    if (!finestra || allargando.current) {
      return
    }
    allargando.current = true
    setAllarga(true)
    try {
      const f = await allargaFinestra(server, canale, finestra, verso)
      if (finestraOra.current === finestra && (f.da !== finestra.da || f.a !== finestra.a)) {
        mostra(f)
      }
    } catch {
      // Senza rete si riprova scorrendo o toccando di nuovo.
    } finally {
      allargando.current = false
      setAllarga(false)
    }
  }

  /** Scorrendo in su dagli ultimi messaggi: un altro pezzo della storia della chat. */
  async function precedenti() {
    const da = messaggi?.[0]?.id
    if (!da || da === primo.current || finestra !== null || allargando.current) {
      return
    }
    allargando.current = true
    setAllarga(true)
    try {
      const m = await messaggiChat(server, uid, canale, null, da)
      if (finestraOra.current !== null) {
        return
      }
      if (!m.length) {
        primo.current = da
        return
      }
      setMessaggi((x) => (x?.[0]?.id === da ? [...m, ...x] : x))
      leggiSchede(m)
      if (wa) {
        const { errori } = await statoWhatsapp(server, m.filter((x) => x.mio).map((x) => x.id))
        setNonPartiti((x) => new Set([...x, ...errori]))
      }
    } catch {
      // Senza rete si riprova scorrendo di nuovo.
    } finally {
      allargando.current = false
      setAllarga(false)
    }
  }

  /** Torna agli ultimi messaggi, da dove si legge e si scrive. */
  function agliUltimi() {
    mostra(null)
    lista.current?.scrollToOffset({ offset: 0, animated: false })
  }

  /** Dopo un invio: il messaggio nuovo e' in fondo. */
  async function dopoInvio() {
    if (finestra) {
      agliUltimi()
    } else {
      await carica()
    }
  }

  useEffect(() => {
    if (!server || !canale) {
      return
    }
    let valido = true
    infoWhatsapp(server, canale)
      .then((info) => {
        if (!valido || !info) {
          return
        }
        setWa(info)
        setContatto(info.partnerId)
        if (info.numero) {
          setChiamata({ numero: info.numero, nome: nomeWhatsapp(nome || '') })
        }
      })
      .catch(() => undefined)
    return () => {
      valido = false
    }
  }, [server, canale, nome])

  useEffect(() => {
    if (tipo !== 'chat' || !server || !canale || !sessione) {
      return
    }
    let valido = true
    void (async () => {
      const partner = await altroNellaChat(server, uid, canale).catch(() => null)
      if (!partner || !valido) {
        return
      }
      setContatto(partner)
      const { utente, numero } = await numeroDelPartner(server, partner)
      // Un collega con il telefono dell'ufficio si chiama sul suo interno.
      let interno = ''
      if (utente && conTelefono(sessione)) {
        interno = (await colleghi(server).catch(() => [])).find((x) => x.id === utente)?.extension || ''
      }
      if (valido && (interno || numero)) {
        setChiamata({ numero: interno || numero, nome: nome || '' })
      }
    })()
    return () => {
      valido = false
    }
  }, [tipo, server, uid, canale, sessione, nome])

  // Aperta: si aggiorna ogni 5 secondi (i nuovi messaggi arrivano cosi').
  // Con l'app in secondo piano non si interroga Odoo (iOS chiude le connessioni
  // e le richieste fallirebbero): al ritorno si aggiorna subito.
  useFocusEffect(
    useCallback(() => {
      void carica()
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') {
          void carica()
        }
      }, 5_000)
      // Chat aperta: niente banner per lei, e un messaggio nuovo si vede subito.
      const via = segnaChatAperta(canale)
      const arrivo = quandoArriva((d) => {
        if (d.model === 'discuss.channel' && d.res_id === canale) {
          void carica()
        }
      })
      const stato = AppState.addEventListener('change', (adesso) => {
        if (adesso === 'active') {
          guasti.current = 0
          void carica()
        }
      })
      return () => {
        clearInterval(timer)
        stato.remove()
        via()
        arrivo()
      }
    }, [carica, canale]),
  )

  async function invia() {
    const pulito = testo.trim()
    if ((!pulito && !allegati.scelti.length) || invio) {
      return
    }
    setInvio(true)
    // Il messaggio e' partito verso Odoo ma la risposta non e' ancora arrivata.
    let inViaggio = false
    // La citazione va sul primo messaggio che parte.
    let citato = risposta?.id
    const manda = async (html: string, ids: number[] = []) => {
      inViaggio = true
      await inviaChat(server, canale, html, !!wa, ids, citato)
      inViaggio = false
      citato = undefined
      setRisposta(null)
    }
    try {
      const file = allegati.scelti.filter((x) => x.genere !== 'posizione')
      const ids: number[] = []
      for (const x of file) {
        let gia = caricati.current.get(x.chiave)
        if (!gia) {
          gia =
            x.genere === 'file'
              ? await caricaFile(server, x.nome || `file-${adesso()}`, x.tipo, await allegati.leggi(x))
              : await caricaFile(server, `${x.nome.replace(/[\\/:*?"<>|]/g, ' ')}.vcf`, 'text/vcard', base64DaTesto(x.vcard))
          caricati.current.set(x.chiave, gia)
        }
        ids.push(gia)
      }
      // WhatsApp di Odoo Enterprise accetta un solo allegato per messaggio.
      const gruppi = wa && !wa.connettore ? ids.map((x) => [x]) : ids.length ? [ids] : []
      let html = pulito ? htmlDaTesto(pulito) : ''
      if (!gruppi.length && html) {
        await manda(html)
        setTesto('')
      }
      let inviati = 0
      for (const g of gruppi) {
        await manda(html, g)
        html = ''
        setTesto('')
        // Quello che e' partito esce dalla striscia: riprovando non si manda due volte.
        file.slice(inviati, inviati + g.length).forEach(allegati.togli)
        inviati += g.length
      }
      for (const x of allegati.scelti) {
        if (x.genere === 'posizione') {
          await manda(htmlPosizione(x.lat, x.lng))
          allegati.togli(x)
        }
      }
      await dopoInvio()
    } catch (e) {
      segnalaErrore(new Error(dettaglio(e)), 'chat: invio')
      const forse = inViaggio && e instanceof ErroreOdoo && (e.tipo === 'rete' || e.tipo === 'occupato')
      Alert.alert(t('lavoro.chat.nonInviato'), forse ? t('lavoro.allegati.forse') : e instanceof Error ? e.message : String(e))
      void carica()
    } finally {
      setInvio(false)
    }
  }

  async function cercaPerContatto(cerca: string): Promise<Opzione[]> {
    const righe = await cercaContatti(server, cerca, { ruolo: null, tipo: null }, 0)
    trovati.current = righe.filter((x) => x.telefono || x.cellulare)
    return trovati.current.map((x) => ({ id: x.id, nome: [x.nome, x.azienda].filter(Boolean).join(' · ') }))
  }

  function prendiContatto(o: Opzione | null) {
    setScegliContatto(false)
    const x = trovati.current.find((y) => y.id === o?.id)
    if (x) {
      allegati.aggiungiContatto(x.nome, vcardDi(x))
    }
  }

  const comanda = useCallback((c: ComandoMotore) => {
    if (motore.current) {
      motore.current.comanda(c)
    } else {
      inAttesa.current.push(c)
      setConMotore(true)
    }
  }, [])

  const collegaMotore = useCallback((m: Motore | null) => {
    motore.current = m
    if (m) {
      inAttesa.current.splice(0).forEach((c) => m.comanda(c))
    }
  }, [])

  /** Play o pausa di un vocale: se ne sente uno alla volta. */
  async function toccaVocale(a: AllegatoChat) {
    if (inChiamata) {
      Alert.alert(t('lavoro.vocale.titolo'), t('lavoro.vocale.inChiamata'))
      return
    }
    if (reg) {
      return
    }
    if (ascolto?.id === a.id) {
      if (!ascolto.carica) {
        comanda({ fai: ascolto.suona ? 'pausa' : 'suona' })
      }
      return
    }
    richiesto.current = a.id
    comanda({ fai: 'ferma' })
    setAscolto({ id: a.id, carica: true, suona: false, ora: 0, durata: 0 })
    try {
      const uri = await scarica(server, a, `vocale-${a.id}`)
      const dati = await new File(uri).base64()
      // Nel frattempo ne e' stato toccato un altro, o e' arrivata una chiamata.
      if (richiesto.current === a.id) {
        comanda({ fai: 'carica', id: a.id, dati, tipo: a.tipo, velocita })
      }
    } catch (e) {
      if (richiesto.current === a.id) {
        richiesto.current = 0
        setAscolto(null)
        segnalaErrore(e, 'chat: vocale')
        Alert.alert(t('lavoro.vocale.titolo'), t('lavoro.vocale.nonApre'))
      }
    }
  }

  function cambiaVelocita() {
    const nuova = velocita === 1 ? 1.5 : velocita === 1.5 ? 2 : 1
    setVelocita(nuova)
    comanda({ fai: 'velocita', velocita: nuova })
  }

  function registra() {
    if (inChiamata) {
      Alert.alert(t('lavoro.vocale.titolo'), t('lavoro.vocale.inChiamata'))
      return
    }
    richiesto.current = 0
    setAscolto(null)
    daInviare.current = false
    setReg({ stato: 'avvio', secondi: 0, livello: 0, dati: '' })
    comanda({ fai: 'registra' })
  }

  function scartaVocale() {
    daInviare.current = false
    comanda({ fai: 'scarta' })
    setReg(null)
  }

  async function inviaVocale(dati: string, secondi: number) {
    setReg({ stato: 'invio', secondi, livello: 0, dati })
    try {
      const allegato = await caricaVocale(server, dati, !!wa?.connettore)
      await inviaChat(server, canale, '', !!wa, [allegato], risposta?.id)
      setReg(null)
      setRisposta(null)
      await dopoInvio()
    } catch (e) {
      // La registrazione resta: si puo' riprovare senza ripeterla.
      setReg({ stato: 'ferma', secondi, livello: 0, dati })
      segnalaErrore(new Error(dettaglio(e)), 'chat: invio vocale')
      Alert.alert(t('lavoro.chat.nonInviato'), e instanceof Error ? e.message : String(e))
    }
  }

  function toccaInviaVocale() {
    if (reg?.stato === 'registra') {
      daInviare.current = true
      setReg({ ...reg, stato: 'invio' })
      comanda({ fai: 'concludi' })
    } else if (reg?.stato === 'ferma') {
      void inviaVocale(reg.dati, reg.secondi)
    }
  }

  function eventoMotore(e: EventoMotore) {
    if (e.ev === 'ascolto') {
      if (e.id === richiesto.current) {
        setAscolto({ id: e.id, carica: false, suona: e.suona, ora: e.ora, durata: e.durata })
      }
    } else if (e.ev === 'erroreAscolto') {
      richiesto.current = 0
      setAscolto(null)
      segnalaErrore(new Error(e.motivo), 'chat: vocale')
      Alert.alert(t('lavoro.vocale.titolo'), t('lavoro.vocale.nonApre'))
    } else if (e.ev === 'registra') {
      setReg((r) => (r && (r.stato === 'avvio' || r.stato === 'registra') ? { ...r, stato: 'registra', secondi: e.secondi, livello: e.livello } : r))
    } else if (e.ev === 'registrato') {
      if (daInviare.current) {
        daInviare.current = false
        void inviaVocale(e.dati, e.secondi)
      } else {
        setReg((r) => (r ? { stato: 'ferma', secondi: e.secondi, livello: 0, dati: e.dati } : r))
      }
    } else if (e.ev === 'riavviato') {
      richiesto.current = 0
      setAscolto(null)
      setReg((r) => (r?.dati ? r : null))
    } else if (e.ev === 'erroreRegistrazione') {
      daInviare.current = false
      setReg(null)
      if (e.nome === 'NotAllowedError') {
        Alert.alert(t('lavoro.vocale.titolo'), t('lavoro.vocale.permesso'), [
          { text: t('comune.annulla'), style: 'cancel' },
          { text: t('lavoro.vocale.impostazioni'), onPress: () => void Linking.openSettings() },
        ])
      } else {
        segnalaErrore(new Error(`${e.nome} ${e.motivo}`), 'chat: registrazione')
        Alert.alert(t('lavoro.vocale.titolo'), t('lavoro.vocale.nonRegistra'))
      }
    }
  }

  // Arriva una chiamata: il microfono e l'audio servono a lei. Quello che si
  // stava registrando si conclude e resta da inviare.
  useEffect(() => {
    if (inChiamata && motore.current) {
      richiesto.current = 0
      motore.current.comanda({ fai: 'ferma' })
      motore.current.comanda({ fai: 'concludi' })
    }
  }, [inChiamata])

  // App in secondo piano: il telefono toglie il microfono, quindi la registrazione si conclude.
  useEffect(() => {
    const stato = AppState.addEventListener('change', (adesso) => {
      if (adesso === 'background') {
        motore.current?.comanda({ fai: 'concludi' })
      }
    })
    return () => stato.remove()
  }, [])

  function apriPezzo(p: Pezzo) {
    if (p.genere === 'telefono') {
      const numero = p.apri || ''
      Alert.alert(p.testo, undefined, [
        { text: t('comune.annulla'), style: 'cancel' },
        { text: t('lavoro.chat.copia'), onPress: () => Clipboard.setString(numero) },
        { text: t('schede.chiama'), onPress: () => chiamaNumero(sessione, numero) },
      ])
    } else if (p.apri) {
      Linking.openURL(p.apri).catch(() => Alert.alert(t('accesso.link'), t('lavoro.chat.linkNonApre')))
    }
  }

  function rispondiA(m: MessaggioChat, attesa = 50) {
    allegati.chiudi()
    setRisposta(m)
    // Dal menu: la tastiera si apre solo quando il menu e' chiuso del tutto.
    setTimeout(() => campo.current?.focus(), attesa)
  }

  /** Tocco su una citazione: si va al messaggio originale. */
  async function vaiA(messaggio: number) {
    const qui = dati.findIndex((m) => m.id === messaggio)
    if (qui >= 0) {
      setEvidenza(messaggio)
      clearTimeout(spegni.current)
      spegni.current = setTimeout(() => setEvidenza(0), 2_500)
      lista.current?.scrollToIndex({ index: qui, viewPosition: 0.5, animated: true })
      return
    }
    const f = await finestraIntorno(server, canale, messaggio).catch(() => null)
    if (f) {
      centrato.current = false
      setEvidenza(messaggio)
      setBersaglio(messaggio)
      setMessaggi(null)
      mostra(f)
    }
  }

  function vociDi(m: MessaggioChat): VoceMenu[] {
    const scritto = posizioneDaHtml(m.testo) ? '' : testoDaHtml(m.testo)
    const link = scritto ? pezziDaHtml(m.testo, server).find((p) => p.genere === 'link')?.apri : undefined
    const voci: VoceMenu[] = []
    if (puoRispondere) {
      voci.push({ icona: 'arrow-undo', testo: t('lavoro.chat.rispondi'), onPress: () => rispondiA(m, 350) })
    }
    if (scritto) {
      voci.push({ icona: 'copy-outline', testo: t('lavoro.chat.copia'), onPress: () => Clipboard.setString(scritto) })
    }
    if (link && link !== scritto) {
      voci.push({ icona: 'link', testo: t('lavoro.chat.copiaLink'), onPress: () => Clipboard.setString(link) })
    }
    return voci
  }

  function apriMenu(m: MessaggioChat, y: number) {
    const voci = reg ? [] : vociDi(m)
    if (voci.length) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
      setMenu({ aperto: true, y, mio: m.mio, testo: riassunto(m), voci })
    }
  }

  const puoRispondere = !wa?.chiusa && !reg && !invio
  const pronto = !!testo.trim() || allegati.scelti.length > 0
  const dati = messaggi ? [...messaggi].reverse() : []
  const posto = bersaglio ? dati.findIndex((m) => m.id === bersaglio) : -1

  // Il messaggio cercato al centro, evidenziato per qualche secondo.
  function centra() {
    if (posto < 0 || centrato.current) {
      return
    }
    centrato.current = true
    lista.current?.scrollToIndex({ index: posto, viewPosition: 0.5, animated: false })
    clearTimeout(spegni.current)
    spegni.current = setTimeout(() => setEvidenza(0), 4_000)
  }

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: scuro ? '#232846' : '#EEF2F8' }]} edges={['top', 'bottom', 'left', 'right']}>
      {/* Scorrere a destra risponde a un messaggio: per tornare indietro si parte dal bordo. */}
      <Stack.Screen options={{ fullScreenGestureEnabled: false }} />
      {/* La stessa sfumatura «Aurora» della scheda Odoo e della scheda GestABLE. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { experimental_backgroundImage: scuro ? AURORA : AURORA_CHIARA }]} />
      <Testata
        titolo={
          wa || tipo === 'whatsapp'
            ? nomeWhatsapp(nome || t('lavoro.whatsapp.app'))
            : tipo === 'chat'
              ? nome || t('lavoro.chat.chat')
              : `# ${nome || t('lavoro.chat.canale')}`
        }
        sottotitolo={wa ? [t('lavoro.whatsapp.app'), wa.numero].filter(Boolean).join(' · ') : undefined}
        // Mentre si registra un vocale non si lascia la chat.
        tocca={contatto && !reg ? { fai: () => apriRecord(router, 'res.partner', contatto), etichetta: t('lavoro.chat.apriContatto') } : undefined}
        destra={
          <View style={s.azioni}>
            {contatto ? (
              <Pressable
                onPress={() => apriRecord(router, 'res.partner', contatto)}
                disabled={!!reg}
                hitSlop={6}
                style={({ pressed }) => [s.chiama, { backgroundColor: c.primarioTenue, opacity: pressed || reg ? 0.6 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={t('lavoro.chat.apriContatto')}
              >
                <Ionicons name="person" size={19} color={c.primario} />
              </Pressable>
            ) : null}
            {chiamata ? (
              <Pressable
                onPress={() => chiamaNumero(sessione, chiamata.numero, chiamata.nome)}
                hitSlop={10}
                style={({ pressed }) => [s.chiama, { backgroundColor: c.verdeTenue, opacity: pressed ? 0.7 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={t('schede.chiamaNome', { nome: chiamata.nome })}
              >
                <Ionicons name="call" size={20} color={c.verde} />
              </Pressable>
            ) : null}
          </View>
        }
      />
      {wa?.account ? (
        <View style={s.account}>
          <PillolaAccount nome={wa.account} colore={coloreAccount(wa.account)} piena />
        </View>
      ) : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!messaggi ? (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        ) : (
          <FlatList
            ref={lista}
            data={dati}
            inverted
            // Dalla ricerca: fino al messaggio trovato si disegna tutto subito, per poterci arrivare.
            initialNumToRender={posto >= 0 ? posto + 12 : 10}
            onContentSizeChange={centra}
            onScrollToIndexFailed={({ index, averageItemLength }) => {
              lista.current?.scrollToOffset({ offset: averageItemLength * index, animated: false })
              setTimeout(() => lista.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }), 150)
            }}
            onEndReached={() => void (finestra ? altri('prima') : precedenti())}
            onEndReachedThreshold={0.4}
            maintainVisibleContentPosition={finestra ? { minIndexForVisible: 0 } : undefined}
            // Lista rovesciata: l'intestazione e' in fondo, sotto l'ultimo messaggio mostrato.
            ListHeaderComponent={
              finestra?.a ? (
                <Pressable
                  onPress={() => void altri('dopo')}
                  disabled={allarga}
                  style={({ pressed }) => [s.successivi, { backgroundColor: c.superficie, opacity: pressed || allarga ? 0.6 : 1 }]}
                  accessibilityRole="button"
                >
                  <Text style={[s.successiviTesto, { color: c.primario }]}>{t('lavoro.chat.successivi')}</Text>
                </Pressable>
              ) : null
            }
            // E il piede e' in cima: gira mentre arrivano i messaggi piu' vecchi.
            ListFooterComponent={allarga ? <ActivityIndicator color={c.primario} style={s.precedenti} /> : null}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={s.contenuto}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={[s.vuoto, { color: c.testo3 }]}>{t('lavoro.chat.vuota')}</Text>}
            renderItem={({ item, index }) => {
              // La lista e' rovesciata: il messaggio "prima" e' quello all'indice successivo.
              const prima = dati[index + 1]
              const nuovoGiorno = !prima || giorno(prima.data) !== giorno(item.data)
              const stessoAutore = prima && prima.autoreId === item.autoreId && !nuovoGiorno
              const posizione = posizioneDaHtml(item.testo)
              const scheda = posizione ? undefined : schede.get(item.id)
              const tieni = (y: number) => apriMenu(item, y)
              const conAutore = !item.mio && !stessoAutore && tipo !== 'chat' && !(wa && !wa.gruppo)
              // Foto e video riempiono la bolla, con il testo sotto; senza altro, l'ora sta sulla foto.
              const immagini = item.allegati.filter(eMedia)
              const altriFile = item.allegati.filter((a) => !eMedia(a))
              const conFoto = immagini.some((a) => !adesivo(a))
              const inCima = !conAutore && !item.citato
              const soloFoto =
                immagini.length > 0 &&
                !adesivo(immagini[immagini.length - 1]) &&
                !altriFile.length &&
                !posizione &&
                !scheda &&
                !item.illeggibile &&
                !testoDaHtml(item.testo).trim()
              return (
                <View>
                  {nuovoGiorno ? (
                    <Text style={[s.giorno, { color: c.testo3 }]}>{giorno(item.data)}</Text>
                  ) : null}
                  <ScorriPerRispondere attivo={puoRispondere} rispondi={() => rispondiA(item)}>
                  <View style={[s.riga, item.mio ? s.rigaMia : s.rigaAltri, { marginTop: stessoAutore ? 6 : spazio.m }]}>
                    <Pressable
                      // Non e' un pulsante: chi usa VoiceOver trova dentro testo, link e allegati.
                      accessible={false}
                      onLongPress={(e) => tieni(e.nativeEvent.pageY)}
                      style={[
                        s.bolla,
                        conFoto && { width: larghezzaFoto },
                        item.mio
                          ? { backgroundColor: c.primario, borderBottomRightRadius: 6 }
                          : { backgroundColor: c.superficie, borderBottomLeftRadius: 6, borderColor: c.bordo, borderWidth: StyleSheet.hairlineWidth },
                        item.id === evidenza && { outlineColor: c.ambra, outlineWidth: 3, outlineStyle: 'solid' },
                      ]}
                    >
                      {conAutore ? (
                        <Text
                          style={[s.autore, { color: c.primario }]}
                          numberOfLines={1}
                          // In un gruppo il contatto e' quello di chi scrive.
                          onPress={item.autoreId && !reg ? () => apriRecord(router, 'res.partner', item.autoreId as number) : undefined}
                        >
                          {item.autore}
                        </Text>
                      ) : null}
                      {item.citato ? (
                        <Citazione
                          server={server}
                          citato={item.citato}
                          chiaro={item.mio}
                          tocca={() => void vaiA(item.citato!.id)}
                          tieni={tieni}
                        />
                      ) : null}
                      {immagini.map((a, i) => {
                        const prima = i === 0
                        const ultima = i === immagini.length - 1
                        const stile = [
                          s.foto,
                          { marginTop: prima ? (inCima ? -9 : 4) : 2, marginBottom: ultima ? (soloFoto ? -7 : 7) : 0 },
                          prima && inCima && s.fotoInCima,
                          ultima && soloFoto && (item.mio ? s.fotoInFondoMia : s.fotoInFondoAltri),
                        ]
                        return a.tipo.startsWith('video/') ? (
                          <VideoBolla
                            key={a.id}
                            server={server}
                            allegato={a}
                            larghezza={larghezzaFoto}
                            stile={stile}
                            motore={motoreAnteprime}
                            tocca={() => void apriFile(a)}
                            tieni={tieni}
                          />
                        ) : (
                          <FotoBolla
                            key={a.id}
                            id={a.id}
                            uri={urlImmagineAllegato(server, a.id)}
                            adesivo={adesivo(a)}
                            mio={item.mio}
                            larghezza={larghezzaFoto}
                            stile={stile}
                            tocca={() => setFoto(a)}
                            tieni={tieni}
                          />
                        )
                      })}
                      {scheda ? (
                        <SchedaLink
                          anteprima={scheda}
                          mio={item.mio}
                          apri={() => apriPezzo({ testo: '', apri: scheda.url, genere: 'link' })}
                          tieni={tieni}
                        />
                      ) : null}
                      {posizione ? null : (
                        <TestoMessaggio html={item.testo} server={server} mio={item.mio} apri={apriPezzo} tieni={tieni} />
                      )}
                      {posizione ? (
                        <Pressable
                          onPress={() => void apriMappa(`${posizione.lat},${posizione.lng}`)}
                          onLongPress={(e) => tieni(e.nativeEvent.pageY)}
                          accessibilityRole="button"
                          style={[s.file, { backgroundColor: item.mio ? 'rgba(255,255,255,0.18)' : c.superficie2 }]}
                        >
                          <Ionicons name="location" size={26} color={item.mio ? c.primarioTesto : c.rosso} />
                          <View style={s.posizione}>
                            <Text style={[s.fileNome, { color: item.mio ? c.primarioTesto : c.testo }]} numberOfLines={1}>
                              {posizione.nome || t('lavoro.allegati.posizione')}
                            </Text>
                            <Text style={[s.apriMappa, { color: item.mio ? c.primarioTesto : c.primario }]} numberOfLines={1}>
                              {t('lavoro.allegati.apriMappa')}
                            </Text>
                          </View>
                        </Pressable>
                      ) : null}
                      {item.illeggibile ? (
                        <Text style={[s.allegato, { color: item.mio ? c.primarioTesto : c.testo2 }]}>
                          {t('lavoro.chat.illeggibile')}
                        </Text>
                      ) : null}
                      {altriFile.map((a) =>
                        a.tipo.startsWith('audio/') ? (
                          <BollaVocale
                            key={a.id}
                            ascolto={ascolto?.id === a.id && !inChiamata ? ascolto : null}
                            velocita={velocita}
                            mio={item.mio}
                            tocca={() => void toccaVocale(a)}
                            vai={(secondi) => comanda({ fai: 'vai', a: secondi })}
                            cambiaVelocita={cambiaVelocita}
                          />
                        ) : (
                          <Pressable
                            key={a.id}
                            // Un biglietto da visita non ha una pagina da mostrare: si vede il nome.
                            onPress={a.tipo.includes('vcard') ? undefined : () => void apriFile(a)}
                            onLongPress={(e) => tieni(e.nativeEvent.pageY)}
                            accessibilityRole="button"
                            style={[s.file, { backgroundColor: item.mio ? 'rgba(255,255,255,0.18)' : c.superficie2 }]}
                          >
                            <Ionicons name={iconaFile(a.tipo)} size={20} color={item.mio ? c.primarioTesto : c.primario} />
                            <Text style={[s.fileNome, { color: item.mio ? c.primarioTesto : c.testo }]} numberOfLines={1}>
                              {a.nome || t('lavoro.chat.file')}
                            </Text>
                          </Pressable>
                        ),
                      )}
                      <View style={[s.piede, soloFoto && s.piedeSuFoto]} pointerEvents={soloFoto ? 'none' : 'auto'}>
                        <Text style={[s.ora, soloFoto && s.oraSuFoto, { color: soloFoto ? '#FFFFFF' : item.mio ? c.primarioTesto : c.testo3 }]}>
                          {item.data ? oraBreve(item.data) : null}
                        </Text>
                        {item.mio && nonPartiti.has(item.id) ? (
                          <Ionicons
                            name="alert-circle"
                            size={17}
                            color={c.primarioTesto}
                            accessibilityLabel={t('lavoro.whatsapp.nonPartito')}
                          />
                        ) : item.mio && conSpunte ? (
                          <Spunte id={item.id} letto={letto} chiaro={item.mio} />
                        ) : null}
                      </View>
                    </Pressable>
                  </View>
                  </ScorriPerRispondere>
                </View>
              )
            }}
          />
        )}

        {finestra?.a ? (
          <Pressable
            onPress={agliUltimi}
            style={({ pressed }) => [s.ultimi, { backgroundColor: c.primario, opacity: pressed ? 0.8 : 1 }]}
            accessibilityRole="button"
          >
            <Ionicons name="arrow-down" size={16} color={c.primarioTesto} />
            <Text style={[s.successiviTesto, { color: c.primarioTesto }]}>{t('lavoro.chat.ultimi')}</Text>
          </Pressable>
        ) : null}
        {senzaRete ? (
          <View style={[s.senzaRete, { backgroundColor: c.superficie, borderColor: c.bordo }]} accessibilityLiveRegion="polite">
            <Ionicons name="cloud-offline-outline" size={16} color={c.testo2} />
            <Text style={[s.senzaReteTesto, { color: c.testo2 }]} numberOfLines={1}>
              {t('lavoro.chat.senzaRete')}
            </Text>
          </View>
        ) : null}
        {wa?.chiusa ? (
          <View style={[s.chiusa, { backgroundColor: c.superficie, borderTopColor: c.bordo }]}>
            <Ionicons name="time-outline" size={18} color={c.testo2} />
            <Text style={[s.chiusaTesto, { color: c.testo2 }]}>{t('lavoro.whatsapp.chiusa')}</Text>
          </View>
        ) : reg ? (
          <BarraRegistrazione reg={reg} colore={wa ? VERDE_WHATSAPP : c.primario} scarta={scartaVocale} invia={toccaInviaVocale} />
        ) : (
          <>
            {risposta ? <BarraRisposta server={server} citato={risposta} annulla={() => setRisposta(null)} /> : null}
            {allegati.scelti.length ? <StrisciaAllegati scelti={allegati.scelti} bloccata={invio} togli={allegati.togli} /> : null}
            <View style={[s.scrivi, { borderTopColor: c.bordo }, (allegati.scelti.length > 0 || risposta) && { borderTopWidth: 0 }]}>
              <Pressable
                onPress={allegati.aperto ? allegati.chiudi : allegati.apri}
                disabled={invio}
                style={({ pressed }) => [s.piu, { opacity: pressed || invio ? 0.5 : 1 }]}
                accessibilityRole="button"
                accessibilityState={{ expanded: allegati.aperto }}
                accessibilityLabel={t(allegati.aperto ? 'lavoro.allegati.chiudi' : 'lavoro.allegati.apri')}
              >
                <Ionicons name={allegati.aperto ? 'close' : 'add'} size={30} color={c.primario} />
              </Pressable>
              <TextInput
                ref={campo}
                style={[s.campo, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]}
                value={testo}
                onChangeText={setTesto}
                onFocus={allegati.chiudi}
                editable={!invio}
                placeholder={allegati.scelti.length ? t('lavoro.allegati.didascalia') : wa ? t('lavoro.whatsapp.scrivi') : t('lavoro.chat.scrivi')}
                placeholderTextColor={c.testo3}
                multiline
                accessibilityLabel={t('lavoro.chat.messaggio')}
              />
              {/* Campo vuoto e nessun allegato: microfono, come in WhatsApp. */}
              <Pressable
                onPress={pronto ? invia : registra}
                disabled={invio}
                style={({ pressed }) => [s.invia, { backgroundColor: wa ? VERDE_WHATSAPP : c.primario, opacity: pressed ? 0.8 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={pronto ? t('lavoro.chat.invia') : t('lavoro.vocale.registra')}
              >
                {invio ? (
                  <ActivityIndicator size="small" color={c.primarioTesto} />
                ) : (
                  <Ionicons name={pronto ? 'arrow-up' : 'mic'} size={22} color={wa ? '#FFFFFF' : c.primarioTesto} />
                )}
              </Pressable>
            </View>
          </>
        )}
        {allegati.montato ? (
          <PannelloAllegati
            key={allegati.giro}
            aperto={allegati.aperto && !reg && !wa?.chiusa}
            server={server}
            attesa={allegati.attesa}
            pronta={allegati.pronta}
            evento={(e) => (e.ev === 'contatto' ? setScegliContatto(true) : allegati.evento(e))}
            riavviata={allegati.riavviata}
          />
        ) : null}
      </KeyboardAvoidingView>
      <MenuMessaggio
        aperto={!!menu?.aperto}
        y={menu?.y || 0}
        mio={!!menu?.mio}
        testo={menu?.testo || ''}
        voci={menu?.voci || []}
        chiudi={() => setMenu((x) => x && { ...x, aperto: false })}
      />
      <SceltaRicerca
        aperto={scegliContatto}
        titolo={t('lavoro.allegati.contatto')}
        cerca={cercaPerContatto}
        scelti={[]}
        chiudi={() => setScegliContatto(false)}
        scegli={prendiContatto}
      />
      {conAnteprime ? <MotoreAnteprima ref={collegaFotografo} server={server} /> : null}
      {conMotore ? <MotoreVocale ref={collegaMotore} server={server} evento={eventoMotore} /> : null}
      <FotoZoom uri={foto ? urlImmagineAllegato(server, foto.id, 2400) : ''} chiudi={chiudiFoto} />
      <Foglio aperto={file !== null} titolo={file?.nome || t('lavoro.chat.file')} chiudi={() => setFile(null)} fatto={t('comune.chiudi')}>
        {file && file.tipo.startsWith('video/') ? (
          locale ? (
            <WebView
              source={{ uri: locale }}
              originWhitelist={['*']}
              allowingReadAccessToURL={Paths.cache.uri}
              allowFileAccess
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              style={{ flex: 1, backgroundColor: '#000' }}
            />
          ) : (
            <Caricamento style={StyleSheet.absoluteFill} />
          )
        ) : file ? (
          // Il file si apre con la sessione di Odoo del telefono (cookie condivisi, come la scheda Odoo).
          <WebView
            source={{ uri: urlFileAllegato(server, file.id) }}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            allowsInlineMediaPlayback
            startInLoadingState
            renderLoading={() => <Caricamento style={StyleSheet.absoluteFill} />}
            style={{ flex: 1, backgroundColor: c.sfondo }}
          />
        ) : null}
      </Foglio>
    </SafeAreaView>
  )
}

/** Estensione del video: il lettore la vuole, e i video di WhatsApp arrivano senza («video_AC5B…»). */
function estensioneVideo(a: AllegatoChat): string {
  const dalNome = /\.(mp4|m4v|mov|3gp|3g2|webm)$/i.exec(a.nome)
  if (dalNome) return dalNome[1].toLowerCase()
  if (a.tipo.includes('3gpp2')) return '3g2'
  if (a.tipo.includes('3gpp')) return '3gp'
  if (a.tipo.includes('quicktime')) return 'mov'
  if (a.tipo.includes('webm')) return 'webm'
  return 'mp4'
}

/** Scarica un video o un vocale con la sessione di Odoo e lo tiene in cache: torna l'indirizzo locale. */
async function scarica(server: string, a: AllegatoChat, nome: string): Promise<string> {
  const f = new File(Paths.cache, nome)
  if (f.exists && (f.size || 0) > 0) {
    return f.uri
  }
  const r = await fetch(urlFileAllegato(server, a.id), { credentials: 'include' })
  if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) {
    throw new Error(`${nome}: HTTP ${r.status} ${r.headers.get('content-type') || ''}`)
  }
  const dati = new Uint8Array(await r.arrayBuffer())
  if (f.exists) {
    f.delete()
  }
  f.create()
  f.write(dati)
  return f.uri
}

/** Gli adesivi di WhatsApp sono file WebP; le foto arrivano in JPEG o PNG. */
function adesivo(a: AllegatoChat): boolean {
  return a.tipo === 'image/webp'
}

/** Foto e video si vedono nella bolla; il resto e' un file con il suo nome. */
function eMedia(a: AllegatoChat): boolean {
  return a.tipo.startsWith('image/') || a.tipo.startsWith('video/')
}

/** Icona di un file allegato secondo il tipo. */
function iconaFile(tipo: string): keyof typeof Ionicons.glyphMap {
  if (tipo.includes('vcard')) return 'person'
  if (tipo === 'application/pdf') return 'document-text'
  return 'document-attach'
}

/** Il motivo vero di un errore, per il registro: il messaggio all'utente resta semplice. */
function dettaglio(e: unknown): string {
  if (e instanceof ErroreOdoo) {
    return `${e.tipo}: ${e.causa || e.message}`
  }
  return e instanceof Error ? e.message : String(e)
}

/** Una spunta grigia: inviato; due grigie: arrivato; due verdi: letto (come WhatsApp). */
function Spunte({ id, letto, chiaro }: { id: number; letto: Letture; chiaro: boolean }) {
  const c = useColori()
  const visto = letto.visto >= id
  const arrivato = visto || letto.ricevuto >= id
  // Sulla bolla colorata il grigio e' il colore del testo attenuato, il verde e' acceso.
  const grigio = chiaro ? c.primarioTesto : c.testo3
  return (
    <Ionicons
      name={arrivato ? 'checkmark-done' : 'checkmark'}
      size={21}
      color={visto ? VERDE_LETTO : grigio}
      style={[s.spunte, !visto && { opacity: 0.75 }]}
      accessibilityLabel={visto ? t('lavoro.chat.letto') : arrivato ? t('lavoro.chat.ricevuto') : t('lavoro.chat.inviato')}
    />
  )
}

// Verde chiaro e acceso: si legge sia sulle bolle viola/blu sia in tema scuro.
const VERDE_LETTO = '#4CF08A'

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: { paddingHorizontal: spazio.m, paddingVertical: spazio.m },
  vuoto: { textAlign: 'center', marginTop: spazio.xl, fontSize: 15 },
  giorno: { textAlign: 'center', fontSize: 12, fontWeight: '600', marginVertical: spazio.m, textTransform: 'capitalize' },
  riga: { flexDirection: 'row' },
  rigaMia: { justifyContent: 'flex-end' },
  rigaAltri: { justifyContent: 'flex-start' },
  bolla: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 7,
    borderRadius: 20,
    shadowColor: '#1B1F3B',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  autore: { fontSize: 13, fontWeight: '700', marginBottom: 2 },
  allegato: { fontSize: 13, marginTop: 4, fontStyle: 'italic' },
  // A filo della bolla: toglie i suoi margini interni.
  foto: { marginHorizontal: -14 },
  fotoInCima: { borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  fotoInFondoMia: { borderBottomLeftRadius: 20, borderBottomRightRadius: 6 },
  fotoInFondoAltri: { borderBottomLeftRadius: 6, borderBottomRightRadius: 20 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 12, maxWidth: 240 },
  fileNome: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  posizione: { flexShrink: 1 },
  apriMappa: { fontSize: 13, marginTop: 1 },
  piede: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-end', gap: 4, marginTop: 2, minHeight: 21 },
  piedeSuFoto: { position: 'absolute', right: 8, bottom: 8, marginTop: 0, paddingHorizontal: 8, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.45)' },
  oraSuFoto: { opacity: 1 },
  ora: { fontSize: 12, opacity: 0.8 },
  spunte: { marginRight: -3, marginVertical: -2 },
  azioni: { flexDirection: 'row', alignItems: 'center', gap: spazio.s },
  chiama: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  successivi: { alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, marginTop: spazio.m },
  precedenti: { marginVertical: spazio.m },
  successiviTesto: { fontSize: 14, fontWeight: '700' },
  ultimi: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, marginVertical: spazio.s },
  senzaRete: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, marginBottom: spazio.s },
  senzaReteTesto: { fontSize: 13, fontWeight: '600' },
  scrivi: { flexDirection: 'row', alignItems: 'flex-end', gap: spazio.s, padding: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  campo: { flex: 1, minHeight: 42, maxHeight: 130, borderWidth: 1, borderRadius: 21, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 10, fontSize: 16 },
  piu: { width: 36, height: 42, alignItems: 'center', justifyContent: 'center', marginRight: -4 },
  account: { alignItems: 'center', paddingTop: spazio.s },
  chiusa: { flexDirection: 'row', alignItems: 'flex-start', gap: spazio.s, padding: spazio.m, borderTopWidth: StyleSheet.hairlineWidth },
  chiusaTesto: { flex: 1, fontSize: 14, lineHeight: 19 },
  invia: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
})
