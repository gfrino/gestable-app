/**
 * Nuovo messaggio WhatsApp: da quale numero di Odoo, a chi (un contatto o un
 * numero scritto a mano) e il primo messaggio. In Odoo una conversazione
 * WhatsApp nasce con il primo messaggio: lo manda il compositore di Odoo, poi
 * si apre la chat. «Da» propone il numero usato l'ultima volta.
 */

import Ionicons from '@expo/vector-icons/Ionicons'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { t } from '../../i18n'
import { leggi, scrivi } from '../../odoo/archivio'
import { cercaContatti, type Contatto } from '../../odoo/contatti'
import { accountWhatsapp, coloreAccount, nuovoWhatsapp, urlAvatar, type AccountWhatsapp } from '../../odoo/lavoro'
import { Avatar } from '../../ui/Avatar'
import { VERDE_WHATSAPP } from '../../ui/BadgeWhatsapp'
import { segnalaErrore } from '../../ui/crash'
import { Testata } from '../../ui/Testata'
import { raggio, spazio, useColori } from '../../ui/tema'
import { useApp } from '../../voip/Contesto'

/** Dove il telefono ricorda da quale numero WhatsApp si e' scritto l'ultima volta. */
const ULTIMO_ACCOUNT = 'whatsapp-ultimo-account'

type Destinatario = { nome: string; numero: string; contatto?: Contatto }

/** Un numero di telefono scritto a mano: almeno 6 cifre e solo cifre, spazi, «+», «-», «/», parentesi. */
function eNumero(testo: string): boolean {
  return /^[+\d\s\-/().]+$/.test(testo.trim()) && testo.replace(/\D/g, '').length >= 6
}

export default function NuovoWhatsapp() {
  const c = useColori()
  const router = useRouter()
  const { sessione } = useApp()
  const server = sessione?.server || ''
  const uid = sessione?.utente.uid || 0

  const [account, setAccount] = useState<AccountWhatsapp[] | null>(null)
  const [da, setDa] = useState<number | null>(null)
  const [cerca, setCerca] = useState('')
  const [trovati, setTrovati] = useState<Contatto[]>([])
  const [a, setA] = useState<Destinatario | null>(null)
  const [testo, setTesto] = useState('')
  const [invio, setInvio] = useState(false)

  useEffect(() => {
    if (!server) {
      return
    }
    accountWhatsapp(server)
      .then((r) => {
        setAccount(r.account)
        // Il numero usato l'ultima volta da questo telefono, se e' ancora collegato; se no quello di Odoo.
        const ultimo = leggi<number>(server, uid, ULTIMO_ACCOUNT)
        setDa(ultimo && r.account.some((x) => x.id === ultimo) ? ultimo : r.predefinito)
      })
      .catch(() => setAccount([]))
  }, [server, uid])

  // Ricerca dei contatti mentre si scrive (una pausa breve per non interrogare Odoo a ogni lettera).
  useEffect(() => {
    const q = cerca.trim()
    if (!server || a || q.length < 2) {
      return
    }
    let valido = true
    const timer = setTimeout(() => {
      cercaContatti(server, q, { ruolo: null, tipo: null }, 0, 20)
        .then((r) => {
          if (valido) {
            setTrovati(r.filter((x) => x.telefono || x.cellulare))
          }
        })
        .catch(() => undefined)
    }, 300)
    return () => {
      valido = false
      clearTimeout(timer)
    }
  }, [server, cerca, a])

  async function invia() {
    const corpo = testo.trim()
    if (!a) {
      Alert.alert(t('lavoro.whatsapp.nuovo'), t('lavoro.whatsapp.scegli'))
      return
    }
    if (!corpo || !da || invio) {
      return
    }
    setInvio(true)
    try {
      const canale = await nuovoWhatsapp(server, {
        account: da,
        partner: a.contatto ? { id: a.contatto.id, telefono: a.contatto.telefono, cellulare: a.contatto.cellulare } : undefined,
        numero: a.contatto ? undefined : a.numero,
        testo: corpo,
      })
      scrivi(server, uid, ULTIMO_ACCOUNT, da)
      router.replace({ pathname: '/messaggi/[id]', params: { id: String(canale), tipo: 'whatsapp', nome: a.nome } })
    } catch (e) {
      segnalaErrore(e instanceof Error ? e : new Error(String(e)), 'whatsapp: nuovo')
      Alert.alert(t('lavoro.chat.nonInviato'), e instanceof Error ? e.message : String(e))
      setInvio(false)
    }
  }

  const q = cerca.trim()
  const pronto = !!a && !!testo.trim() && !!da

  return (
    <SafeAreaView style={[s.pagina, { backgroundColor: c.sfondo }]} edges={['top', 'bottom', 'left', 'right']}>
      <Testata titolo={t('lavoro.whatsapp.nuovo')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!account ? (
          <ActivityIndicator style={{ marginTop: spazio.xxl }} color={VERDE_WHATSAPP} />
        ) : !account.length ? (
          <Text style={[s.vuoto, { color: c.testo2 }]}>{t('lavoro.whatsapp.nessunAccount')}</Text>
        ) : (
          <>
            {account.length > 1 ? (
              <View style={s.sezione}>
                <Text style={[s.etichetta, { color: c.testo2 }]}>{t('lavoro.whatsapp.da')}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.pillole}>
                  {account.map((x) => {
                    const scelto = x.id === da
                    const colore = coloreAccount(x.nome)
                    return (
                      <Pressable
                        key={x.id}
                        onPress={() => setDa(x.id)}
                        style={[s.pillola, { backgroundColor: scelto ? colore : `${colore}1F`, borderColor: colore }]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: scelto }}
                      >
                        <Text style={[s.pillolaTesto, { color: scelto ? '#FFFFFF' : colore }]} numberOfLines={1}>
                          {x.nome}
                        </Text>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              </View>
            ) : null}

            <View style={s.sezione}>
              <Text style={[s.etichetta, { color: c.testo2 }]}>{t('lavoro.whatsapp.a')}</Text>
              {a ? (
                <View style={[s.scelto, { backgroundColor: c.superficie, borderColor: c.bordo }]}>
                  <Avatar
                    url={a.contatto?.foto ? urlAvatar(server, 'res.partner', a.contatto.id) : undefined}
                    nome={a.nome}
                    lato={36}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.nome, { color: c.testo }]} numberOfLines={1}>
                      {a.nome}
                    </Text>
                    <Text style={[s.numero, { color: c.testo2 }]} numberOfLines={1}>
                      {a.numero}
                    </Text>
                  </View>
                  <Pressable onPress={() => setA(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('comune.annulla')}>
                    <Ionicons name="close-circle" size={22} color={c.testo3} />
                  </Pressable>
                </View>
              ) : (
                <TextInput
                  style={[s.campo, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]}
                  value={cerca}
                  onChangeText={setCerca}
                  placeholder={t('lavoro.whatsapp.cerca')}
                  placeholderTextColor={c.testo3}
                  autoFocus
                  autoCorrect={false}
                  accessibilityLabel={t('lavoro.whatsapp.a')}
                />
              )}
            </View>

            {a ? (
              <View style={{ flex: 1 }}>
                <Text style={[s.nota, { color: c.testo3 }]}>{t('lavoro.whatsapp.primo')}</Text>
              </View>
            ) : (
              <FlatList
                style={{ flex: 1 }}
                keyboardShouldPersistTaps="handled"
                data={q.length >= 2 ? trovati : []}
                keyExtractor={(x) => String(x.id)}
                ListHeaderComponent={
                  eNumero(q) ? (
                    <Pressable
                      onPress={() => setA({ nome: q, numero: q })}
                      style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie : 'transparent' }]}
                    >
                      <View style={[s.iconaNumero, { backgroundColor: `${VERDE_WHATSAPP}22` }]}>
                        <Ionicons name="logo-whatsapp" size={20} color={VERDE_WHATSAPP} />
                      </View>
                      <Text style={[s.nome, { color: c.testo }]} numberOfLines={1}>
                        {t('lavoro.whatsapp.alNumero', { n: q })}
                      </Text>
                    </Pressable>
                  ) : null
                }
                renderItem={({ item }) => {
                  const numero = item.cellulare || item.telefono
                  return (
                    <Pressable
                      onPress={() => setA({ nome: item.nome, numero, contatto: item })}
                      style={({ pressed }) => [s.riga, { backgroundColor: pressed ? c.superficie : 'transparent' }]}
                    >
                      <Avatar url={item.foto ? urlAvatar(server, 'res.partner', item.id) : undefined} nome={item.nome} lato={40} />
                      <View style={{ flex: 1 }}>
                        <Text style={[s.nome, { color: c.testo }]} numberOfLines={1}>
                          {item.nome}
                        </Text>
                        <Text style={[s.numero, { color: c.testo2 }]} numberOfLines={1}>
                          {[numero, item.azienda].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                    </Pressable>
                  )
                }}
              />
            )}

            <View style={[s.scrivi, { borderTopColor: c.bordo }]}>
              <TextInput
                style={[s.messaggio, { backgroundColor: c.superficie, borderColor: c.bordo, color: c.testo }]}
                value={testo}
                onChangeText={setTesto}
                placeholder={t('lavoro.whatsapp.scrivi')}
                placeholderTextColor={c.testo3}
                multiline
                accessibilityLabel={t('lavoro.chat.messaggio')}
              />
              <Pressable
                onPress={invia}
                disabled={!pronto || invio}
                style={({ pressed }) => [s.invia, { backgroundColor: pronto ? VERDE_WHATSAPP : c.superficie2, opacity: pressed ? 0.8 : 1 }]}
                accessibilityRole="button"
                accessibilityLabel={t('lavoro.chat.invia')}
              >
                {invio ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="arrow-up" size={22} color={pronto ? '#FFFFFF' : c.testo3} />
                )}
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  vuoto: { textAlign: 'center', marginTop: spazio.xl, fontSize: 15, paddingHorizontal: spazio.l },
  sezione: { paddingHorizontal: spazio.l, paddingTop: spazio.m, gap: spazio.s },
  etichetta: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  pillole: { gap: spazio.s },
  pillola: { paddingHorizontal: 14, height: 34, borderRadius: 17, borderWidth: 1, justifyContent: 'center' },
  pillolaTesto: { fontSize: 14, fontWeight: '700' },
  campo: { height: 46, borderWidth: 1, borderRadius: raggio.m, paddingHorizontal: 14, fontSize: 16 },
  scelto: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, padding: spazio.s, paddingRight: spazio.m, borderWidth: 1, borderRadius: raggio.m },
  riga: { flexDirection: 'row', alignItems: 'center', gap: spazio.m, paddingHorizontal: spazio.l, paddingVertical: spazio.s },
  iconaNumero: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  nome: { fontSize: 16, fontWeight: '600' },
  numero: { fontSize: 13, marginTop: 1 },
  nota: { fontSize: 13, textAlign: 'center', marginTop: spazio.l, paddingHorizontal: spazio.l },
  scrivi: { flexDirection: 'row', alignItems: 'flex-end', gap: spazio.s, padding: spazio.s, borderTopWidth: StyleSheet.hairlineWidth },
  messaggio: { flex: 1, minHeight: 42, maxHeight: 130, borderWidth: 1, borderRadius: 21, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 10, fontSize: 16 },
  invia: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
})
