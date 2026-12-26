import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

/**
 * L'app e' davanti (AppState «active»)? Le schermate modali si aprono e si chiudono solo
 * cosi': aperte o chiuse con l'app dietro (chiamata da CallKit col telefono bloccato) iOS
 * le lasciava nere o ferme sopra l'app, che non rispondeva piu' ai tocchi.
 */
export function useDavanti(): boolean {
  const [davanti, setDavanti] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setDavanti(s === 'active'))
    return () => sub.remove()
  }, [])
  return davanti
}
