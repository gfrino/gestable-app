/** Testi: area «telefono» (vedi src/i18n/index.ts). Chiavi «telefono.nome». */

export const it = {
  // Schermata della chiamata: a che punto e' la chiamata
  'telefono.fase.composizione': 'Chiamata in corso...',
  'telefono.fase.squillo': 'Squilla...',
  'telefono.fase.inArrivo': 'Chiamata in arrivo',
  'telefono.fase.collegamento': 'Collegamento...',
  'telefono.fase.riconnessione': 'Rete debole, riconnessione...',
  'telefono.fase.finita': 'Chiamata terminata',
  'telefono.inArrivo': 'In arrivo',
  'telefono.inUscita': 'In uscita',
  'telefono.sconosciuto': 'Sconosciuto',
  'telefono.inAttesa': ' · in attesa',
  // Avvisi durante la chiamata
  'telefono.avvisoRete': 'Connessione debole: potrebbero sentirti a tratti. Prova il Wi‑Fi.',

  // Tasti della chiamata (una riga sola)
  'telefono.muto': 'Muto',
  'telefono.tastierino': 'Tastierino',
  'telefono.attesa': 'Attesa',
  'telefono.nascondi': 'Nascondi',
  'telefono.riaggancia': 'Riaggancia',
  'telefono.rispondi': 'Rispondi',
  'telefono.rifiuta': 'Rifiuta',
  'telefono.trasferisci': 'Trasferisci',

  // Trasferimento a un collega
  'telefono.passaA': 'Passa la chiamata a',
  'telefono.passaAcollega': 'Passa la chiamata a {nome}',
  'telefono.passataA': 'Passata a {nome}',
  'telefono.nessunCollega': 'Nessun collega con il telefono.',
  'telefono.trasferimentoNonRiuscito': 'Trasferimento non riuscito',

  // Uscita dell'audio
  'telefono.audio': 'Audio',
  'telefono.vivavoce': 'Vivavoce',
  'telefono.auricolare': 'Telefono',
  'telefono.bluetooth': 'Bluetooth',
  'telefono.cuffie': 'Cuffie',

  // Marchio della linea
  'telefono.poweredBy': 'Powered by',

  // Chiamare da qualsiasi schermata
  'telefono.nonPartita': 'Chiamata non partita',
  'telefono.senzaSip':
    'Il telefono di GestABLE non e’ attivo per il tuo utente: chiedi all’amministratore di Odoo di darti una linea nel centralino.',
  'telefono.senzaUscita':
    'Con la tua linea GestABLE riceve, ma non chiama ancora verso l’esterno. Chiama dal Mac o con il cellulare.',
  'telefono.interniNo': 'Gli interni dei colleghi non si chiamano ancora dal telefono: chiamali sul loro numero.',

  // Android: permesso e notifica della chiamata in corso
  'telefono.permessoTitolo': 'Chiamate di GestABLE',
  'telefono.permessoTesto': 'Consenti a GestABLE di gestire le sue chiamate, per riceverle anche a telefono bloccato.',
  'telefono.ok': 'Consenti',
  'telefono.canaleInCorso': 'Chiamata in corso',
  'telefono.notificaInCorso': 'Chiamata GestABLE in corso',
  'telefono.schermoIntero': 'Le chiamate non accendono lo schermo: consenti le notifiche a schermo intero.',
  'telefono.schermoInteroApri': 'Consenti',

  // Perche' una chiamata non e' riuscita (SIP)
  'telefono.sip.occupato': 'Il numero e’ occupato.',
  'telefono.sip.rifiutata': 'Chiamata rifiutata.',
  'telefono.sip.nonRaggiungibile': 'Numero non raggiungibile.',
  'telefono.sip.inesistente': 'Numero inesistente.',
  'telefono.sip.incompleto': 'Numero incompleto.',
  'telefono.sip.audioIncompatibile': 'L’audio della chiamata non si e’ potuto collegare.',
  'telefono.sip.autenticazione': 'Accesso al centralino rifiutato: esci e rientra.',
  'telefono.sip.collegamento': 'Centralino non raggiungibile: controlla la rete.',
  'telefono.sip.nonRisponde': 'Il centralino non risponde.',
  'telefono.sip.nessunaRisposta': 'Nessuna risposta.',
  'telefono.sip.microfono': 'Serve il permesso del microfono (Impostazioni del telefono).',
  'telefono.sip.nonRiuscita': 'Chiamata non riuscita ({causa}).',
  'telefono.sip.nonCollegato': 'Il telefono non e’ collegato al centralino: riprova tra poco.',

  // Riga dello stato della linea
  'telefono.linea.pronto': 'Pronto: ricevi e fai chiamate',
  'telefono.linea.cellulare': 'Chiami con la linea del cellulare',
  'telefono.linea.soloEntrata': 'Pronto: ricevi chiamate (in uscita non da GestABLE)',
  'telefono.linea.nonDisponibile': 'Non disponibile: le chiamate non squillano qui',
  'telefono.linea.collegamento': 'Collegamento al centralino...',
  'telefono.linea.senzaSip': 'Telefono non attivo per il tuo utente',
  'telefono.linea.guasto': 'Non collegato: {motivo}',
  'telefono.linea.guastoRiprovo': 'Non collegato: riprovo da solo',
  'telefono.linea.tentativo': '{motivo} (tentativo {n})',
  'telefono.linea.serverOccupato': 'Server Odoo in riavvio: riprovo da solo',
  'telefono.erroreSconosciuto': 'errore sconosciuto',

  // Risposte del centralino senza messaggio
  'telefono.operazioneNonRiuscita': 'Operazione non riuscita.',
}

export const en: Record<keyof typeof it, string> = {
  'telefono.fase.composizione': 'Calling...',
  'telefono.fase.squillo': 'Ringing...',
  'telefono.fase.inArrivo': 'Incoming call',
  'telefono.fase.collegamento': 'Connecting...',
  'telefono.fase.riconnessione': 'Weak network, reconnecting...',
  'telefono.fase.finita': 'Call ended',
  'telefono.inArrivo': 'Incoming',
  'telefono.inUscita': 'Outgoing',
  'telefono.sconosciuto': 'Unknown',
  'telefono.inAttesa': ' · on hold',
  'telefono.avvisoRete': 'Weak connection: you may be breaking up. Try Wi‑Fi.',

  'telefono.muto': 'Mute',
  'telefono.tastierino': 'Keypad',
  'telefono.attesa': 'Hold',
  'telefono.nascondi': 'Hide',
  'telefono.riaggancia': 'Hang up',
  'telefono.rispondi': 'Answer',
  'telefono.rifiuta': 'Decline',
  'telefono.trasferisci': 'Transfer',
  'telefono.passaA': 'Transfer the call to',
  'telefono.passaAcollega': 'Transfer the call to {nome}',
  'telefono.passataA': 'Transferred to {nome}',
  'telefono.nessunCollega': 'No colleague has a phone.',
  'telefono.trasferimentoNonRiuscito': 'Transfer failed',

  'telefono.audio': 'Audio',
  'telefono.vivavoce': 'Speaker',
  'telefono.auricolare': 'Phone',
  'telefono.bluetooth': 'Bluetooth',
  'telefono.cuffie': 'Headphones',

  'telefono.poweredBy': 'Powered by',

  'telefono.nonPartita': "Couldn't place the call",
  'telefono.senzaSip':
    "GestABLE calling isn't enabled for your user: ask your Odoo administrator for a line in the phone system.",
  'telefono.senzaUscita':
    "With your line GestABLE receives calls but can't call out yet. Call from your Mac or your mobile line.",
  'telefono.interniNo': "Colleagues' extensions can't be called from the phone yet: call their number instead.",

  'telefono.permessoTitolo': 'GestABLE calls',
  'telefono.permessoTesto': 'Allow GestABLE to manage its calls, so they ring even when the phone is locked.',
  'telefono.ok': 'Allow',
  'telefono.canaleInCorso': 'Ongoing call',
  'telefono.notificaInCorso': 'GestABLE call in progress',
  'telefono.schermoIntero': "Calls won't wake the screen: allow full-screen notifications.",
  'telefono.schermoInteroApri': 'Allow',

  'telefono.sip.occupato': 'The number is busy.',
  'telefono.sip.rifiutata': 'Call declined.',
  'telefono.sip.nonRaggiungibile': 'Number unreachable.',
  'telefono.sip.inesistente': "This number doesn't exist.",
  'telefono.sip.incompleto': 'Incomplete number.',
  'telefono.sip.audioIncompatibile': "The call audio couldn't be connected.",
  'telefono.sip.autenticazione': 'The phone system refused access: sign out and back in.',
  'telefono.sip.collegamento': "Can't reach the phone system: check your connection.",
  'telefono.sip.nonRisponde': 'The phone system is not responding.',
  'telefono.sip.nessunaRisposta': 'No answer.',
  'telefono.sip.microfono': 'Microphone permission needed (phone Settings).',
  'telefono.sip.nonRiuscita': 'Call failed ({causa}).',
  'telefono.sip.nonCollegato': "The phone isn't connected to the phone system: try again shortly.",

  'telefono.linea.pronto': 'Ready: make and receive calls',
  'telefono.linea.cellulare': 'Calls use your mobile line',
  'telefono.linea.soloEntrata': 'Ready: receive calls (no outgoing calls from GestABLE)',
  'telefono.linea.nonDisponibile': "Unavailable: calls won't ring here",
  'telefono.linea.collegamento': 'Connecting to the phone system...',
  'telefono.linea.senzaSip': 'Calling not enabled for your user',
  'telefono.linea.guasto': 'Not connected: {motivo}',
  'telefono.linea.guastoRiprovo': 'Not connected: retrying automatically',
  'telefono.linea.tentativo': '{motivo} (attempt {n})',
  'telefono.linea.serverOccupato': 'Odoo server restarting: retrying automatically',
  'telefono.erroreSconosciuto': 'unknown error',

  'telefono.operazioneNonRiuscita': 'The operation failed.',
}
