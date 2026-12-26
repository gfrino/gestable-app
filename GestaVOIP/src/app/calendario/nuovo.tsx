/**
 * Nuovo appuntamento: il modulo completo, aperto sul giorno scelto nel
 * calendario o, dalla scheda di un contatto, con quel contatto gia' invitato.
 */

import { useLocalSearchParams } from 'expo-router'
import { ModuloEvento } from '../../ui/calendario/ModuloEvento'

export default function NuovoAppuntamento() {
  const { giorno, contatto, contattoNome } = useLocalSearchParams<{ giorno?: string; contatto?: string; contattoNome?: string }>()
  return <ModuloEvento id={null} giorno={giorno} contatto={contatto ? Number(contatto) : undefined} contattoNome={contattoNome} />
}
