/**
 * Tipi del modulo «events» di Node per JsSIP 3.14 (UA e RTCSession estendono
 * EventEmitter<Mappa>). L'app non carica i tipi di Node: qui c'e' solo quello
 * che serve a JsSIP. In esecuzione «events» arriva dal pacchetto npm omonimo.
 */
declare module 'events' {
  type Mappa = Record<string, unknown[]>
  type Nome<T> = Extract<keyof T, string>
  export class EventEmitter<T extends { [K in keyof T]: unknown[] } = Mappa> {
    on<K extends Nome<T>>(evento: K, fn: (...args: T[K]) => void): this
    once<K extends Nome<T>>(evento: K, fn: (...args: T[K]) => void): this
    off<K extends Nome<T>>(evento: K, fn: (...args: T[K]) => void): this
    addListener<K extends Nome<T>>(evento: K, fn: (...args: T[K]) => void): this
    removeListener<K extends Nome<T>>(evento: K, fn: (...args: T[K]) => void): this
    removeAllListeners<K extends Nome<T>>(evento?: K): this
    emit<K extends Nome<T>>(evento: K, ...args: T[K]): boolean
    listenerCount<K extends Nome<T>>(evento: K): number
    setMaxListeners(n: number): this
  }
  export default EventEmitter
}
