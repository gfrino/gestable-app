/**
 * Lo stato condiviso dall'app: chi e' collegato, a quale Odoo, e il telefono.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Alert, AppState } from 'react-native'
import { t } from '../i18n'
import { avvisoProva, messaggioNonAutorizzato, messaggioNonVerificabile, verificaServer as autorizzato } from '../odoo/autorizzati'
import { accedi, accediDallaPagina, confermaCodice, dimenticaContesto, ErroreOdoo, esci, infoServer, infoSessione, sessioneAutomatica, type InfoServer, type Utente } from '../odoo/client'
import { dimenticaMenu } from '../odoo/capacita'
import { dimenticaProgetti } from '../odoo/progetti'
import { conTelefono, dimenticaSessione, leggiSessione, salvaSessione, type Sessione } from '../odoo/sessione'
import { chiamaNumero } from '../ui/chiama'
import { segnalaErrore, utenteCrash } from '../ui/crash'
import { telefono, type StatoTelefono } from './telefono'
import { svuota as svuotaArchivio } from '../odoo/archivio'
import { togliTelefono } from '../notifiche/push'
import { pulisciNotificheLette } from '../notifiche/lette'
import { ascolta, chiediSiri, prendiNumeroInAttesa } from '../../modules/gestable-nativo'

type Fase = 'caricamento' | 'fuori' | 'dentro'

/**
 * Odoo chiude la sessione dopo 7 giorni in cui non e' stata rinnovata
 * (`sessions.max_inactivity_seconds`, 604800 s) e il cookie scade insieme.
 * Le schermate native dell'app non la rinnovano: lo fa solo
 * /web/session/get_session_info (touch). Si chiama all'avvio e quando l'app
 * torna davanti, al massimo ogni 12 ore.
 */
const RINNOVO_MS = 12 * 60 * 60 * 1000
let ultimoRinnovo = 0

function rinnovaSessione(server: string) {
  if (Date.now() - ultimoRinnovo < RINNOVO_MS) {
    return
  }
  ultimoRinnovo = Date.now()
  // Senza rete si riprova al prossimo ritorno davanti.
  infoSessione(server).catch(() => {
    ultimoRinnovo = 0
  })
}

type ValoreApp = {
  fase: Fase
  sessione: Sessione | null
  verificaServer: (indirizzo: string) => Promise<InfoServer>
  /** Con la verifica in due passaggi attiva lancia ErroreOdoo di tipo 'codice'. */
  entra: (server: string, info: InfoServer, email: string, password: string) => Promise<void>
  /** Secondo passo dell'accesso: il codice della verifica in due passaggi. */
  entraConCodice: (server: string, info: InfoServer, codice: string) => Promise<void>
  /** Odoo senza VOIP AI: si salva solo l'indirizzo, l'accesso lo fa Odoo. */
  entraSoloOdoo: (server: string) => Promise<void>
  esci: () => Promise<void>
}

const ContestoApp = createContext<ValoreApp | null>(null)

export function ProviderApp({ children }: { children: ReactNode }) {
  const [fase, setFase] = useState<Fase>('caricamento')
  const [sessione, setSessione] = useState<Sessione | null>(null)

  const chiudiLocale = useCallback(async () => {
    await dimenticaSessione()
    dimenticaMenu()
    dimenticaProgetti()
    dimenticaContesto()
    svuotaArchivio()
    setSessione(null)
    setFase('fuori')
  }, [])

  useEffect(() => {
    let vivo = true
    leggiSessione().then((s) => {
      if (!vivo) {
        return
      }
      setSessione(s)
      setFase(s ? 'dentro' : 'fuori')
      // Un server tolto dalla lista di ticinoWEB esce anche da chi era gia'
      // dentro. Se la lista non si puo' verificare (niente rete) non si caccia
      // nessuno: si riprova al prossimo avvio.
      if (s) {
        autorizzato(s.server).then((esito) => {
          if (vivo && esito === 'non-autorizzato') {
            void chiudiLocale()
            Alert.alert(t('accesso.serverNonAbilitato'), messaggioNonAutorizzato())
          } else if (vivo && esito === 'autorizzato') {
            // Prova gratuita agli ultimi giorni: un avviso al giorno, senza prezzi ne' link.
            void avvisoProva(s.server).then((testo) => {
              if (vivo && testo) {
                Alert.alert(t('accesso.provaTitolo'), testo)
              }
            })
          }
        })
      }
    })
    return () => {
      vivo = false
    }
  }, [chiudiLocale])

  // La sessione Odoo non deve scadere solo perche' si usano le schermate native.
  useEffect(() => {
    if (!sessione) {
      return
    }
    rinnovaSessione(sessione.server)
    pulisciNotificheLette(sessione.server).catch(() => undefined)
    const sub = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') {
        rinnovaSessione(sessione.server)
        pulisciNotificheLette(sessione.server).catch(() => undefined)
      }
    })
    return () => sub.remove()
  }, [sessione])

  // Senza VOIP AI Siri, Apple Intelligence e i Recenti del Telefono chiamano dalla SIM
  // (e la chiamata finisce nei Recenti dell'app).
  useEffect(() => {
    if (!sessione || conTelefono(sessione)) {
      return
    }
    const inAttesa = prendiNumeroInAttesa()
    if (inAttesa) {
      chiamaNumero(sessione, inAttesa)
    }
    return ascolta('onChiama', ({ numero }) => chiamaNumero(sessione, numero))
  }, [sessione])

  // Il telefono si accende con la sessione e si spegne con lei.
  useEffect(() => {
    if (!sessione || !conTelefono(sessione)) {
      return
    }
    telefono.suSessioneScaduta = () => void chiudiLocale()
    utenteCrash(`${sessione.db}:${sessione.utente.uid}`)
    telefono.avvia(sessione).catch((e) => segnalaErrore(e, 'avvio telefono'))
    // Siri («Chiama Mario con GestABLE») e i Recenti del Telefono di iOS: anche
    // quando hanno aperto loro l'app (numero in attesa).
    const daFuori = (numero: string) => {
      telefono.chiama(numero).catch((e) => segnalaErrore(e, 'chiamata da Siri o Recenti'))
    }
    const inAttesa = prendiNumeroInAttesa()
    if (inAttesa) {
      daFuori(inAttesa)
    }
    const via = ascolta('onChiama', ({ numero }) => daFuori(numero))
    // Il permesso per Siri si chiede una volta sola (iOS non lo richiede piu').
    void chiediSiri().catch(() => false)
    return via
  }, [sessione, chiudiLocale])

  const apri = useCallback(async (server: string, info: InfoServer, utente: Utente & { db?: string }) => {
    // Senza VOIP AI database e azienda li dice la sessione appena aperta.
    const nuova: Sessione = {
      server,
      db: info.db || utente.db || '',
      azienda: info.company || utente.company || '',
      utente: { uid: utente.uid, name: utente.name, login: utente.login, company: utente.company },
      voip: info.voip,
    }
    await salvaSessione(nuova)
    setSessione(nuova)
    setFase('dentro')
  }, [])

  const valore = useMemo<ValoreApp>(
    () => ({
      fase,
      sessione,
      verificaServer: async (indirizzo) => {
        // Prima la lista dei server autorizzati, poi il server stesso: chi non
        // e' abilitato lo sa subito, senza digitare la password.
        const esito = await autorizzato(indirizzo)
        if (esito === 'non-autorizzato') {
          // La schermata di accesso offre la prova gratuita.
          throw new ErroreOdoo('licenza', messaggioNonAutorizzato())
        }
        if (esito === 'non-verificabile') {
          throw new ErroreOdoo('rete', messaggioNonVerificabile())
        }
        const info = await infoServer(indirizzo)
        // Odoo demo (accesso senza password): si entra subito, come nel browser.
        if (!info.voip) {
          const demo = await sessioneAutomatica(indirizzo)
          if (demo) {
            await apri(indirizzo, info, demo)
          }
        }
        return info
      },
      entra: async (server, info, email, password) => {
        // Con VOIP AI si conosce il database e si entra via JSON; senza, dalla
        // pagina di login di Odoo, che il database lo sceglie da sola.
        const utente = info.voip
          ? await accedi(server, info.db, email.trim(), password)
          : await accediDallaPagina(server, email.trim(), password)
        await apri(server, info, utente)
      },
      entraConCodice: async (server, info, codice) => {
        const utente = await confermaCodice(server, codice)
        await apri(server, info, info.voip ? utente : (await infoSessione(server)) || utente)
      },
      entraSoloOdoo: async (server) => {
        const nuova: Sessione = {
          server,
          db: '',
          azienda: '',
          utente: { uid: 0, name: '', login: '', company: '' },
          voip: false,
        }
        await salvaSessione(nuova)
        setSessione(nuova)
        setFase('dentro')
      },
      esci: async () => {
        const server = sessione?.server
        if (conTelefono(sessione)) {
          await telefono.ferma()
        }
        if (server) {
          // Prima della chiusura della sessione: la richiesta vuole l'utente collegato.
          await togliTelefono(server)
          await esci(server)
        }
        await chiudiLocale()
      },
    }),
    [fase, sessione, chiudiLocale, apri],
  )

  return <ContestoApp.Provider value={valore}>{children}</ContestoApp.Provider>
}

export function useApp(): ValoreApp {
  const v = useContext(ContestoApp)
  if (!v) {
    throw new Error('useApp fuori da ProviderApp')
  }
  return v
}

export function useTelefono(): StatoTelefono {
  return useSyncExternalStore(
    (fn) => telefono.osserva(fn),
    () => telefono.leggi(),
  )
}
