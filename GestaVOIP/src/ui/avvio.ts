/**
 * La scheda scelta come prima in Impostazioni si apre una volta sola, all'avvio.
 * Il Tastierino («/») fa il salto se e' lui la prima schermata; se l'app e' gia'
 * partita su un'altra scheda (dopo l'accesso si va dritti su GestABLE),
 * l'avvio e' fatto e toccando Tastierino si resta li'.
 */

let fatto = false

export function avvioFatto(): boolean {
  return fatto
}

export function segnaAvvio() {
  fatto = true
}
