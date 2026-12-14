/**
 * Copia negli Appunti. In questa build non c'e' un modulo nativo per gli
 * Appunti (arriva con la build successiva): copiaPossibile e' falso, i
 * pulsanti di copia non si mostrano e i testi si copiano tenendoli premuti.
 */

/** Questa build sa copiare (altrimenti i testi si copiano tenendoli premuti). */
export const copiaPossibile = false

/** Dopo quanto la password sparisce dagli Appunti. */
export const SECONDI_APPUNTI = 60

/** Copia un testo normale. Vero se e' andata. */
export async function copia(_testo: string): Promise<boolean> {
  return false
}

/** Copia una password, che sparisce dagli Appunti dopo SECONDI_APPUNTI. */
export async function copiaSegreta(_testo: string): Promise<boolean> {
  return false
}
