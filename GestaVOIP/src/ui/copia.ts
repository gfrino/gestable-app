/**
 * Copia negli Appunti. Le password si copiano «segrete»: su iPhone restano su
 * questo telefono (non passano agli Appunti del Mac) e iOS le cancella da solo
 * dopo un minuto; su Android l'app le cancella dopo un minuto, se negli
 * Appunti c'e' ancora la stessa password (anche quando si torna nell'app).
 */

import { requireOptionalNativeModule } from "expo-modules-core";
import { AppState, Platform } from "react-native";
import {
  copiaSegretaNativa,
  copiaSegretaNativaPossibile,
} from "../../modules/gestable-nativo";

// expo-clipboard c'e' dalla 1.5.2: nelle build precedenti (OTA) non si carica,
// e si copia solo dove c'e' la copia nativa; altrimenti la password si mostra
// e si copia tenendola premuta.
type ModuloAppunti = typeof import("expo-clipboard");
const Clipboard: ModuloAppunti | null = requireOptionalNativeModule(
  "ExpoClipboard",
)
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require("expo-clipboard") as ModuloAppunti)
  : null;

/** Questa build sa copiare (altrimenti i testi si copiano tenendoli premuti). */
export const copiaPossibile =
  !!Clipboard || (Platform.OS === "ios" && copiaSegretaNativaPossibile);

/** Dopo quanto la password sparisce dagli Appunti. */
export const SECONDI_APPUNTI = 60;

let daCancellare: { testo: string; entro: number } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

async function cancellaSeAncoraLi(): Promise<void> {
  const x = daCancellare;
  if (!x || !Clipboard || Date.now() < x.entro) {
    return;
  }
  daCancellare = null;
  try {
    // Solo se l'utente non ha copiato altro nel frattempo.
    if ((await Clipboard.getStringAsync()) === x.testo) {
      await Clipboard.setStringAsync("");
    }
  } catch {
    // App in secondo piano: Android non lascia leggere gli Appunti, si riprova al ritorno.
    daCancellare = x;
  }
}

AppState.addEventListener("change", (stato) => {
  if (stato === "active") {
    void cancellaSeAncoraLi();
  }
});

/** Testo qualsiasi (utente, indirizzo, email). false = questa build non sa copiare. */
export async function copia(testo: string): Promise<boolean> {
  if (!Clipboard) {
    return false;
  }
  await Clipboard.setStringAsync(testo);
  return true;
}

/**
 * Una password: solo su questo telefono dove si puo', e via dagli Appunti dopo
 * un minuto. false = questa build non sa copiare.
 */
export async function copiaSegreta(testo: string): Promise<boolean> {
  if (
    Platform.OS === "ios" &&
    (await copiaSegretaNativa(testo, SECONDI_APPUNTI))
  ) {
    return true;
  }
  if (!Clipboard) {
    return false;
  }
  await Clipboard.setStringAsync(testo);
  daCancellare = { testo, entro: Date.now() + SECONDI_APPUNTI * 1000 };
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(
    () => void cancellaSeAncoraLi(),
    SECONDI_APPUNTI * 1000 + 200,
  );
  return true;
}
