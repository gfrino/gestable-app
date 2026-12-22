/** Secondi come «0:07» o «12:30». */
export function minuti(secondi: number): string {
  const n = Math.max(0, Math.floor(secondi))
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`
}
