/**
 * Tutti i testi dell'app, per lingua. Ogni area ha il suo file con
 * `export const it = {...}` e `export const en: Record<keyof typeof it, string> = {...}`:
 * cosi' l'inglese non puo' dimenticare una chiave.
 */

import * as accesso from './accesso'
import * as calendario from './calendario'
import * as comune from './comune'
import * as crm from './crm'
import * as fatturazione from './fatturazione'
import * as ferie from './ferie'
import * as fp from './fp'
import * as helpdesk from './helpdesk'
import * as lavoro from './lavoro'
import * as notifiche from './notifiche'
import * as password from './password'
import * as presenze from './presenze'
import * as progetti from './progetti'
import * as schede from './schede'
import * as tap from './tap'
import * as spese from './spese'
import * as telefono from './telefono'
import * as vendite from './vendite'
import * as voipai from './voipai'
import * as incasso from './incasso'

type Dizionario = Record<string, string>

const GRUPPI: { it: Dizionario; en: Dizionario }[] = [comune, accesso, schede, calendario, telefono, lavoro, spese, helpdesk, ferie, crm, vendite, incasso, tap, fatturazione, fp, presenze, voipai, password, progetti, notifiche]

function unisci(lingua: 'it' | 'en'): Dizionario {
  return Object.assign({}, ...GRUPPI.map((g) => g[lingua]))
}

export const TESTI: Record<'it' | 'en', Dizionario> = {
  it: unisci('it'),
  en: unisci('en'),
}
