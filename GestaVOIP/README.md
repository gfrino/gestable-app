# GestaVOIP

Softphone per iPhone e Android collegato a Odoo: il telefono dell'ufficio in tasca.

Usa il modulo Odoo **VOIP AI** (`ai_telemarketing_twilio`, repo
`gfrino/tw-ai-marketing-automation`, dalla versione 17.0.2.54.1) e, dalla 2.0,
chiama in **SIP su Asterisk** (linea VoipTel): niente piu' Twilio nell'app.
Specifica: `ai_telemarketing_twilio/docs/MOBILE_SIP.md` nel repo di VOIP AI.
I numeri Twilio squillano solo sul Mac e nel browser.

## Cosa fa

L'app funziona con ogni Odoo autorizzato da ticinoWEB (modulo `tw_app_allowlist`),
17 e 19, con o senza VOIP AI. La barra in basso è la stessa per tutti:

| Scheda | Quando c'è |
| --- | --- |
| Tastierino, Recenti | solo con VOIP AI 2.36 o successiva (il telefono) |
| Contatti, Calendario | sempre; se in Odoo manca l'app Contatti o Calendario la scheda spiega di chiedere all'amministratore di installarla, e si attiva da sola appena c'è |
| Odoo | sempre; senza telefono l'app si apre qui |

Le app presenti si leggono dai menu che Odoo dà al suo client web
(`/web/webclient/load_menus`, ogni utente li può leggere; l'elenco dei moduli
lo legge solo l'amministratore): `src/odoo/capacita.ts`, controllo in
`src/ui/RichiedeApp.tsx`. Un'app che manca dai menu o non è installata o
l'utente non ha i permessi: in tutti e due i casi serve l'amministratore.

L'accesso è con email e password di Odoo (e il codice della verifica in due
passaggi, se attiva): con VOIP AI dalla route del modulo, senza dal modulo di
login di Odoo (`accediDallaPagina` in `src/odoo/client.ts`). Chi entra con
Google o Microsoft usa la pagina di Odoo ("Accedi con Google o Microsoft"): la
sessione vive solo nella vista Odoo, e Contatti, Calendario, Messaggi e
Attività chiedono l'accesso con email.

Odoo è una vista web (`src/ui/VistaOdoo.tsx`) che usa la stessa sessione
dell'app. I numeri cliccati in Odoo partono dal softphone se c'è, altrimenti
dal telefono del sistema; i link verso altri siti si aprono nel browser.

Il menu ☰ (in alto a sinistra in ogni scheda) prende il posto della barra in
alto di Odoo:

- **Presenze**: entrata e uscita (il pallino rosso/verde di Odoo), con le ore di oggi; solo se c'è l'app Presenze.
- **Messaggi**: le chat e i canali di Discuss (bolle, invio, segnate lette
  all'apertura) e le **Notifiche** (la posta in arrivo di Odoo); toccarne una
  apre il record in Odoo.
- **Attività**: in ritardo, oggi, prossime; un tocco apre il record, la spunta
  la segna fatta.
- **Impostazioni** del telefono (solo con VOIP AI), ed **Esci**.

I numeri accanto a Messaggi e Attività si contano come in Odoo (notifiche più
chat con qualcosa da leggere; attività di oggi e in ritardo).

La scheda **Contatti** cerca nei contatti di Odoo per nome,
azienda, email o numero, con i filtri Tutti / Aziende / Persone e la lista a
pagine con le lettere; senza ricerca nasconde i nomi che iniziano con simboli
(numeri «+41…» creati dalle chiamate, «"Nome" <email>» creati dalle email).
La scheda del contatto ha Chiama (dal telefono dell'app), Messaggio, Email,
Mappa, i recapiti, le etichette, le note e, per le aziende, le persone; **+**
crea una persona o un'azienda. Odoo 19 non ha il campo cellulare: i campi si
leggono dal server.

La scheda **Calendario** mostra i miei appuntamenti di
Odoo una settimana alla volta: giorni da scorrere di lato con un pallino dove
c'è qualcosa, l'agenda del giorno (in corso evidenziato), il dettaglio con
luogo, videochiamata, partecipanti e risposta all'invito (Ci sono / Forse / No),
e **+** per un appuntamento nuovo (titolo, giorno, ora, durata, luogo, note).
Toccato di nuovo, il tasto Calendario torna a oggi.

Nella scheda **Odoo** la barra in alto di Odoo è nascosta: il pulsante a destra
apre il pannello di Odoo (sottomenu dell'app e utente), e il tasto Odoo in
basso porta sempre alla **home**, la griglia delle app con ricerca, presa dal
menu di Odoo (`src/ui/odooIniettato.ts`, Odoo 17 e 19). Il softphone web di VOIP
AI dentro l'app non si collega al centralino: il telefono è l'app.

Con il telefono:

- **Accesso** con l'indirizzo di Odoo, email e password. Il server viene
  verificato prima della password e mostra il nome dell'azienda. Con la
  verifica in due passaggi attiva in Odoo l'app chiede poi il codice (app di
  autenticazione o email) e lo passa alla pagina `/web/login/totp` di Odoo,
  senza la casella «ricorda il dispositivo»: con lo User-Agent dell'app Odoo
  17 e 19 rispondono 500.
- **Tastierino** sempre utilizzabile: dalla terza cifra mostra fino a due
  contatti di Odoo sopra i tasti (solo quelli con un nome), e il pulsante
  **Nome** apre la ricerca per nome o azienda con la tastiera del telefono.
- **Chiamate in arrivo** dal centralino o sul numero diretto, anche con l'app
  chiusa e il telefono bloccato: squillo e schermata li fa il sistema
  (CallKit su iPhone, notifica di chiamata a tutto schermo su Android).
- **In chiamata**: muto, tastierino (toni), vivavoce e Bluetooth, attesa. Il
  trasferimento si fa dal softphone di Odoo; gli interni dei colleghi non si
  chiamano ancora dal telefono.
- **Powered by VoipTel** con il logo dove si chiama (Tastierino, chiamata, Info).
- **Recenti**: le proprie chiamate dal registro di Odoo, un tocco richiama.
- **Impostazioni**: disponibile / non disponibile, ricezione delle chiamate del
  centralino, interno e numero diretto, uscita.

## Solo server autorizzati da ticinoWEB

L'app funziona solo con gli Odoo che ticinoWEB ha messo nella lista, nell'Odoo
interno (modulo `tw_app_allowlist`, repo `gfrino/extra-addons-tw-internal-ticinoweb-only`,
menu **App GestABLE › Server autorizzati**). La lista si scarica da
`https://ticinoweb.online/tw_app/allowlist`, firmata Ed25519: nell'app c'e'
solo la chiave pubblica (`src/odoo/autorizzati.ts`).

- All'accesso: un server fuori lista e' rifiutato prima della password.
- All'avvio: chi era dentro un server tolto dalla lista viene fatto uscire.
- Senza rete vale l'ultima lista valida, fino a 30 giorni; senza nessuna lista
  valida un nuovo accesso non parte (chi e' gia' dentro resta).

Il controllo protegge l'app pubblicata sugli store: chi ricompila il codice
(repo pubblico) puo' toglierlo.

## Come funziona

| Pezzo | Dove |
|---|---|
| Login | `/ai_telemarketing/mobile/info` (nome del database), poi il login standard `/web/session/authenticate`. La sessione e' il cookie di Odoo, gestito dal sistema. |
| Account SIP | `/ai_telemarketing/mobile/sip`: `ws_url`, `uri`, `username`, `password`, `outbound` (`sip: false` = telefono non attivo per l'utente). Password solo nel portachiavi, riletta a ogni avvio. |
| Notifiche di chiamata | `/ai_telemarketing/mobile/call_device` con il token PushKit (iPhone, `apns_env`) o Expo (Android), a ogni avvio e quando cambia; `/call_device/remove` all'uscita o con «non disponibile» |
| Chiamata in arrivo | notifica `voipai_call` → chiamata sullo schermo e registrazione SIP (header `X-VoipAI-Device`) → `/mobile/call_ready` → INVITE con `X-VoipAI-Log` = `call_id`. `voipai_cancel` la chiude (non se gia' risposta qui). |
| Chiamata in uscita | `sip:<numero>@<host>` con `X-VoipAI-Res: <modello>,<id>` dalla scheda; il numero mostrato lo sceglie il server. Il registro lo chiude Asterisk. |
| Contatti, colleghi, registro, risposta | le stesse route del softphone in Odoo (`/voice/answered`, `/voice/incoming_check`) |

Pezzi del telefono (`src/voip/`): `sip.ts` (JsSIP su react-native-webrtc),
`sistema.ts` (CallKit / ConnectionService con react-native-callkeep),
`telefono.ts` (stato e flussi), `compitoChiamata.ts` (task Android delle
notifiche), `avvioChiamate.tsx` (avvio senza schermata). Nativo:
`plugins/chiamate-voip-ios.js` (PushKit + CallKit in Swift, anche ad app
chiusa), `plugins/chiamate-android.js` (servizio di chiamata) e
`modules/gestable-nativo/android` (notifica di chiamata a tutto schermo).
Notifica e INVITE della stessa chiamata hanno la stessa UUID (SHA-256 del
`call_id`), cosi' il sistema non mostra mai due chiamate.

Codice: `src/odoo/` (Odoo), `src/voip/` (telefono e API), `src/app/` (schermate,
Expo Router), `src/ui/` (tema e componenti).

Icone, splash e logo in `assets/` vengono dal logo GestABLE (originale in
`DEVELOPMENT/GestABLE/Grafiche`, fuori da questo repo); i colori del tema in
`src/ui/tema.ts` sono quelli del logo.

Il telefono gestisce esplicitamente i guasti che fanno perdere chiamate: rete
che cade (si riprova con attese crescenti, senza arrendersi), telefono che si
risveglia dopo ore (si ri-registra a ogni ritorno in primo piano), annullamento
perso (si chiede a Odoo ogni 4 secondi se squilla ancora). In secondo piano
senza chiamate il telefono si stacca da Asterisk: lo sveglia la notifica.

## Stack

Expo SDK 57 (React Native 0.86, New Architecture), Expo Router, TypeScript,
JsSIP 3.14.2 (la stessa versione del softphone di Odoo), react-native-webrtc 155,
react-native-callkeep 4.6, expo-notifications + expo-task-manager (notifiche di
chiamata Android), React Native Firebase 27 solo per Crashlytics (e il
`google-services.json` che serve a FCM su Android).

## Cosa serve prima di poter ricevere chiamate

Nessuna di queste cose e' facoltativa per le chiamate in arrivo. Quelle in
uscita funzionano anche senza.

1. **Asterisk** collegato a VOIP AI e l'utente con una linea VoipTel nel
   centralino (altrimenti `/mobile/sip` risponde `false` e l'app lo spiega nel Tastierino).
2. **iPhone**: la chiave APNs (topic `com.ticinoweb.gestavoip.voip`) sul relay
   delle notifiche (`tw_app_allowlist`): le notifiche VoIP partono da li'.
3. **Android**: `google-services.json` del progetto Firebase in questa cartella
   (nel `.gitignore`) e le credenziali FCM nel progetto Expo: il relay manda le
   notifiche con il servizio push di Expo.

Senza `google-services.json` l'app si compila lo stesso: mancano le notifiche
di chiamata su Android e i report dei crash.

## Costruirla

Expo Go non basta: WebRTC e CallKit hanno codice nativo e serve una development build.

```bash
npm install
npx expo run:ios        # serve un iPhone vero per le chiamate: il simulatore non ha CallKit e PushKit
npx expo run:android
```

Due trappole della build locale:

- **Non da iCloud Drive.** Il percorso `Mobile Documents` ha uno spazio e lo
  script di Xcode che impacchetta il JavaScript (generato da React Native) non lo
  regge; iCloud inoltre scarica dal disco pezzi di `node_modules`. Si compila da
  una copia fuori da iCloud, con un `npm install` fatto li':

  ```bash
  rsync -a --exclude node_modules --exclude /ios --exclude /android --exclude .expo ./ ~/.cache/gestavoip-build/
  cd ~/.cache/gestavoip-build && npm install
  LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 GESTAVOIP_APS_ENV=development npx expo run:ios
  ```

  `LANG` serve a CocoaPods, che senza UTF-8 si ferma con un errore di codifica.
  `/ios` e `/android` con la barra: senza, rsync salta anche le cartelle native
  di `modules/gestable-nativo` e la build non trova il modulo.
- **iOS 27 vuole le scene.** Un'app compilata con l'SDK di iOS 27 che non adotta
  `UIScene` viene chiusa all'avvio. Il modello nativo di Expo 57 non lo fa
  ancora: ci pensa `plugins/ciclo-scene-ios.js` (lo stesso `SceneDelegate` del
  modello di Expo 58). Con il passaggio a SDK 58 il plugin non fa piu' nulla e
  si puo' togliere.

Per le build da distribuire si usa EAS (`npx eas-cli@latest build`): va prima
collegato il progetto EAS dell'organizzazione `ticinoweb` (`eas init`).
Le build di sviluppo che devono ricevere push dalla sandbox di Apple si fanno con
`GESTAVOIP_APS_ENV=development`; TestFlight e App Store vogliono `production`
(il default).

## Aggiornamenti senza build (OTA)

Dalla 0.1.3 (build 4) l'app riceve gli aggiornamenti di EAS Update sul canale
`production` (le build di sviluppo su `development`). Schermate, testi e logica
in JavaScript si pubblicano senza build e senza TestFlight:

```bash
npx eas-cli@latest update --channel production --message "cosa cambia"
```

L'app scarica l'aggiornamento all'avvio e lo usa subito se arriva entro 3
secondi, altrimenti dall'avvio successivo.

Un aggiornamento arriva solo alle build con lo stesso codice nativo: la
`runtimeVersion` e' l'impronta del nativo (`policy: 'fingerprint'`), senza
versione e numero di build (`fingerprint.config.js`). Librerie native, permessi,
`infoPlist`, plugin, icona e SDK cambiano l'impronta: serve una build nuova, e
l'aggiornamento pubblicato prima non la raggiunge (ne' danneggia le vecchie).

## Controlli

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```
