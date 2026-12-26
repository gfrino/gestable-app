// Punto d'ingresso: l'app (Expo Router), la superficie senza finestra di CarPlay
// e quella delle chiamate svegliate da una notifica.
import { AppRegistry } from 'react-native'
import 'expo-router/entry'
import { RadiceAuto } from './src/auto/RadiceAuto'
import { RadiceChiamate } from './src/voip/avvioChiamate'
// Android: il task delle notifiche di chiamata va definito all'avvio, anche ad app chiusa.
import './src/voip/compitoChiamata'
// iPhone: il task che toglie le notifiche delle chat lette al computer.
import './src/notifiche/lette'

// CarPlay: avviata dalla scena dell'auto (plugins/carplay-siri.js), anche ad app chiusa.
AppRegistry.registerComponent('GestableAuto', () => RadiceAuto)
// iPhone: avviata da ChiamateVoip.swift (plugins/chiamate-voip-ios.js) dopo una notifica VoIP.
AppRegistry.registerComponent('GestableChiamate', () => RadiceChiamate)
