/**
 * Una password: utente, password (nascosta finche' non si tocca l'occhio,
 * poi di nuovo nascosta dopo 30 secondi o uscendo dall'app), sito, email,
 * telefono, cliente, cassetta, etichette e note. Copia di ogni campo, stella
 * delle preferite e, per chi puo' scrivere nella cassetta, «Modifica».
 */

import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { t } from "../../i18n";
import {
  cambiaPreferita,
  cassette,
  dettaglioPassword,
  MODELLO_PASSWORD,
  urlApribile,
  type DettaglioPassword,
  type Forza,
} from "../../odoo/password";
import { apriInOdooWeb } from "../../ui/apriRecord";
import { Caricamento } from "../../ui/Caricamento";
import { copia, copiaPossibile, copiaSegreta } from "../../ui/copia";
import { data } from "../../ui/formatoCrm";
import { Avviso, useLetturaPassword } from "../../ui/password/LetturaPassword";
import { Pulsante } from "../../ui/Pulsante";
import { Testata } from "../../ui/Testata";
import { raggio, spazio, useColori, type Colori } from "../../ui/tema";
import { useApp } from "../../voip/Contesto";

/** Dopo quanto la password mostrata torna nascosta. */
const SECONDI_VISIBILE = 30;

export default function SchedaPassword() {
  const c = useColori();
  const router = useRouter();
  const { id: idTesto } = useLocalSearchParams<{ id: string }>();
  const id = Number(idTesto) || 0;
  const { sessione } = useApp();
  const server = sessione?.server || "";
  const uid = sessione?.utente.uid || 0;
  const [p, setP] = useState<DettaglioPassword | null>(null);
  const [scrittura, setScrittura] = useState(false);
  const [problema, setProblema] = useState("");
  const [ricarica, setRicarica] = useState(false);
  const [visibile, setVisibile] = useState<string | null>(null);
  const [occupato, setOccupato] = useState(false);
  const [avviso, setAvviso] = useState<{ testo: string; n: number }>({
    testo: "",
    n: 0,
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { leggi, foglio } = useLetturaPassword(server);

  const nascondi = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setVisibile(null);
  }, []);

  // Uscendo dall'app (o dalla schermata) la password torna nascosta.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (stato) => {
      if (stato !== "active") nascondi();
    });
    return () => {
      sub.remove();
      nascondi();
    };
  }, [nascondi]);

  const aggiorna = useCallback(async () => {
    if (!server || !id) {
      return;
    }
    try {
      const d = await dettaglioPassword(server, uid, id);
      if (!d) {
        setProblema(t("password.nonTrovata"));
        return;
      }
      setP(d);
      setProblema("");
      cassette(server, uid)
        .then((cs) =>
          setScrittura(!!cs.find((x) => x.id === d.cassettaId)?.scrittura),
        )
        .catch(() => undefined);
    } catch (e) {
      setProblema(e instanceof Error ? e.message : String(e));
    }
  }, [server, uid, id]);

  useFocusEffect(
    useCallback(() => {
      void aggiorna();
      return () => nascondi();
    }, [aggiorna, nascondi]),
  );

  async function tiraGiu() {
    setRicarica(true);
    await aggiorna();
    setRicarica(false);
  }

  function mostraAvviso(testo: string) {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setAvviso((a) => ({ testo, n: a.n + 1 }));
  }

  async function prendiPassword(): Promise<string | null> {
    if (!p) return null;
    if (visibile !== null) return visibile;
    setOccupato(true);
    try {
      return await leggi(p.id, p.cassettaId, p.cassetta);
    } catch (e) {
      Alert.alert(
        t("password.nonLetta"),
        e instanceof Error ? e.message : String(e),
      );
      return null;
    } finally {
      setOccupato(false);
    }
  }

  async function mostra() {
    if (visibile !== null) {
      nascondi();
      return;
    }
    const pw = await prendiPassword();
    if (pw === null) return;
    setVisibile(pw);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(nascondi, SECONDI_VISIBILE * 1000);
  }

  async function copiaPw() {
    const pw = await prendiPassword();
    if (pw === null) return;
    if (!pw) {
      Alert.alert(p?.nome || "", t("password.vuota"));
      return;
    }
    await copiaSegreta(pw);
    mostraAvviso(t("password.copiata"));
  }

  async function copiaTesto(x: string) {
    await copia(x);
    mostraAvviso(t("password.copiato"));
  }

  async function stella() {
    if (!p) return;
    const prima = p.preferita;
    setP({ ...p, preferita: !prima });
    void Haptics.selectionAsync();
    try {
      await cambiaPreferita(server, p.id);
    } catch (e) {
      setP((x) => (x ? { ...x, preferita: prima } : x));
      Alert.alert(
        t("password.nonSalvata"),
        e instanceof Error ? e.message : String(e),
      );
    }
  }

  function apri(url: string) {
    Linking.openURL(url).catch(() =>
      Alert.alert(t("schede.link"), t("schede.nessunaAppLink")),
    );
  }

  if (!p) {
    return (
      <SafeAreaView
        style={[s.pagina, { backgroundColor: c.sfondo }]}
        edges={["top", "left", "right"]}
      >
        <Testata titolo={t("password.titolo")} />
        {problema ? (
          <Text style={[s.problema, { color: c.rosso }]}>{problema}</Text>
        ) : (
          <Caricamento style={{ marginTop: spazio.xxl }} />
        )}
      </SafeAreaView>
    );
  }

  const forza = coloreForza(p.forza, c);

  return (
    <SafeAreaView
      style={[s.pagina, { backgroundColor: c.sfondo }]}
      edges={["top", "left", "right"]}
    >
      <Testata
        titolo={p.nome || t("password.titolo")}
        sottotitolo={p.cassetta}
        destra={
          <View style={s.azioni}>
            <Pressable
              onPress={() => void stella()}
              hitSlop={8}
              style={s.tasto}
              accessibilityRole="button"
              accessibilityLabel={
                p.preferita
                  ? t("password.nonPreferita")
                  : t("password.preferita")
              }
            >
              <Ionicons
                name={p.preferita ? "star" : "star-outline"}
                size={24}
                color={p.preferita ? c.ambra : c.primario}
              />
            </Pressable>
            {scrittura ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/password/modifica",
                    params: { id: String(p.id) },
                  })
                }
                hitSlop={8}
                style={s.tasto}
                accessibilityRole="button"
              >
                <Text
                  style={[s.modifica, { color: c.primario }]}
                  numberOfLines={1}
                >
                  {t("password.modifica")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={s.contenuto}
        refreshControl={
          <RefreshControl
            refreshing={ricarica}
            onRefresh={() => void tiraGiu()}
            tintColor={c.primario}
          />
        }
      >
        <Sezione>
          {p.utente ? (
            <Campo
              etichetta={t("password.utente")}
              valore={p.utente}
              onCopia={() => void copiaTesto(p.utente)}
            />
          ) : null}

          {/* Password: nascosta, occhio per vederla, copia */}
          <View
            style={[
              s.campo,
              p.utente && s.separa,
              p.utente && { borderTopColor: c.bordo },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[s.etichetta, { color: c.testo2 }]}>
                {t("password.password")}
              </Text>
              <Text
                style={[
                  s.segreto,
                  { color: c.testo },
                  visibile === null && s.puntini,
                ]}
                numberOfLines={visibile === null ? 1 : 4}
                selectable={visibile !== null}
                accessibilityLabel={
                  visibile === null ? t("password.password") : undefined
                }
              >
                {visibile === null ? "••••••••••" : visibile || "—"}
              </Text>
            </View>
            <Tasto
              icona={visibile === null ? "eye-outline" : "eye-off-outline"}
              etichetta={
                visibile === null
                  ? t("password.mostra")
                  : t("password.nascondi")
              }
              onPress={() => void mostra()}
              occupato={occupato}
            />
            {copiaPossibile ? (
              <Tasto
                icona="copy-outline"
                etichetta={t("password.copiaPassword")}
                onPress={() => void copiaPw()}
              />
            ) : null}
          </View>
          {visibile && !copiaPossibile ? (
            <Text style={[s.piccolo, { color: c.testo3 }]}>
              {t("password.tieniPremuto")}
            </Text>
          ) : null}

          {p.forza !== null || p.aggiornata ? (
            <View style={s.pillole}>
              {p.forza !== null ? (
                <View style={[s.pillola, { backgroundColor: forza.sfondo }]}>
                  <Ionicons
                    name="shield-checkmark"
                    size={13}
                    color={forza.testo}
                  />
                  <Text
                    style={[s.pillolaTesto, { color: forza.testo }]}
                    numberOfLines={1}
                  >
                    {t(`password.forza${p.forza}`)}
                  </Text>
                </View>
              ) : null}
              {p.aggiornata ? (
                <Text
                  style={[s.piccolo, { color: c.testo3 }]}
                  numberOfLines={1}
                >
                  {t("password.aggiornata", { data: data(p.aggiornata) })}
                </Text>
              ) : null}
            </View>
          ) : null}
        </Sezione>

        {p.url || p.email || p.telefono ? (
          <Sezione>
            {p.url ? (
              <Campo
                etichetta={t("password.sito")}
                valore={p.url}
                onCopia={() => void copiaTesto(p.url)}
              >
                <Tasto
                  icona="open-outline"
                  etichetta={t("password.apriSito")}
                  onPress={() => apri(urlApribile(p.url))}
                />
              </Campo>
            ) : null}
            {p.email ? (
              <Campo
                etichetta={t("password.email")}
                valore={p.email}
                onCopia={() => void copiaTesto(p.email)}
                separa={!!p.url}
              >
                <Tasto
                  icona="mail-outline"
                  etichetta={t("password.email")}
                  onPress={() => apri(`mailto:${p.email}`)}
                />
              </Campo>
            ) : null}
            {p.telefono ? (
              <Campo
                etichetta={t("password.telefono")}
                valore={p.telefono}
                onCopia={() => void copiaTesto(p.telefono)}
                separa={!!(p.url || p.email)}
              >
                <Tasto
                  icona="call-outline"
                  etichetta={t("password.telefono")}
                  onPress={() =>
                    apri(`tel:${p.telefono.replace(/[^\d+]/g, "")}`)
                  }
                />
              </Campo>
            ) : null}
          </Sezione>
        ) : null}

        {p.partner ? (
          <Sezione titolo={t("password.cliente")}>
            <Pressable
              onPress={
                p.partnerId
                  ? () =>
                      router.push({
                        pathname: "/contatti/[id]",
                        params: { id: String(p.partnerId) },
                      })
                  : undefined
              }
              disabled={!p.partnerId}
              style={s.riga}
              accessibilityRole="button"
            >
              <Ionicons
                name="person-circle-outline"
                size={24}
                color={c.primario}
              />
              <Text
                style={[s.valore, { color: c.testo, flex: 1 }]}
                numberOfLines={2}
              >
                {p.partner}
              </Text>
              {p.partnerId ? (
                <Ionicons name="chevron-forward" size={18} color={c.testo3} />
              ) : null}
            </Pressable>
          </Sezione>
        ) : null}

        {p.etichette.length ? (
          <Sezione titolo={t("password.etichette")}>
            <View style={s.etichette}>
              {p.etichette.map((x) => (
                <View
                  key={x}
                  style={[s.tag, { backgroundColor: c.primarioTenue }]}
                >
                  <Text
                    style={[s.tagTesto, { color: c.primario }]}
                    numberOfLines={1}
                  >
                    {x}
                  </Text>
                </View>
              ))}
            </View>
          </Sezione>
        ) : null}

        {p.note ? (
          <Sezione titolo={t("password.note")}>
            <Text style={[s.note, { color: c.testo }]} selectable>
              {p.note}
            </Text>
          </Sezione>
        ) : null}

        <Pulsante
          testo={t("password.apriInOdoo")}
          variante="tenue"
          icona="arrow-forward-circle"
          onPress={() => apriInOdooWeb(router, MODELLO_PASSWORD, p.id)}
        />
      </ScrollView>

      <Avviso testo={avviso.testo} n={avviso.n} />
      {foglio}
    </SafeAreaView>
  );
}

function coloreForza(f: Forza, c: Colori): { sfondo: string; testo: string } {
  if (f === 4 || f === 3) return { sfondo: c.verdeTenue, testo: c.verde };
  if (f === 2) return { sfondo: c.ambraTenue, testo: c.ambra };
  return { sfondo: c.rossoTenue, testo: c.rosso };
}

function Sezione({
  titolo,
  children,
}: {
  titolo?: string;
  children: ReactNode;
}) {
  const c = useColori();
  return (
    <View
      style={[
        s.sezione,
        { backgroundColor: c.superficie, borderColor: c.bordo },
      ]}
    >
      {titolo ? (
        <Text style={[s.sezioneTitolo, { color: c.testo2 }]}>{titolo}</Text>
      ) : null}
      {children}
    </View>
  );
}

function Campo({
  etichetta,
  valore,
  onCopia,
  separa,
  children,
}: {
  etichetta: string;
  valore: string;
  onCopia: () => void;
  separa?: boolean;
  children?: ReactNode;
}) {
  const c = useColori();
  return (
    <View
      style={[
        s.campo,
        separa && s.separa,
        separa && { borderTopColor: c.bordo },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[s.etichetta, { color: c.testo2 }]}>{etichetta}</Text>
        <Text
          style={[s.valore, { color: c.testo }]}
          numberOfLines={2}
          selectable
        >
          {valore}
        </Text>
      </View>
      {children}
      {copiaPossibile ? (
        <Tasto
          icona="copy-outline"
          etichetta={`${t("password.copia")} ${etichetta}`}
          onPress={onCopia}
        />
      ) : null}
    </View>
  );
}

function Tasto({
  icona,
  etichetta,
  onPress,
  occupato,
}: {
  icona: keyof typeof Ionicons.glyphMap;
  etichetta: string;
  onPress: () => void;
  occupato?: boolean;
}) {
  const c = useColori();
  return (
    <Pressable
      onPress={onPress}
      disabled={occupato}
      hitSlop={4}
      style={({ pressed }) => [
        s.tastoTondo,
        {
          backgroundColor: pressed ? c.primarioTenue : c.superficie2,
          opacity: occupato ? 0.5 : 1,
        },
      ]}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
    >
      <Ionicons name={icona} size={20} color={c.primario} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  problema: {
    fontSize: 15,
    textAlign: "center",
    marginTop: spazio.xl,
    paddingHorizontal: spazio.xl,
  },
  azioni: { flexDirection: "row", alignItems: "center", gap: spazio.xs },
  tasto: {
    minWidth: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  modifica: { fontSize: 17, fontWeight: "600" },
  contenuto: {
    padding: spazio.l,
    paddingBottom: spazio.xxl * 3,
    gap: spazio.m,
  },
  sezione: {
    padding: spazio.m,
    borderRadius: raggio.l,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spazio.s,
  },
  sezioneTitolo: {
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  campo: {
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.s,
    minHeight: 52,
  },
  separa: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spazio.s },
  etichetta: { fontSize: 13, fontWeight: "600" },
  valore: { fontSize: 16, fontWeight: "600" },
  segreto: {
    fontSize: 18,
    fontWeight: "600",
    fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }),
  },
  puntini: { letterSpacing: 2 },
  tastoTondo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  pillole: {
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.s,
    flexWrap: "wrap",
  },
  pillola: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    height: 24,
    borderRadius: 12,
  },
  pillolaTesto: { fontSize: 12, fontWeight: "700" },
  piccolo: { fontSize: 13 },
  riga: {
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.m,
    minHeight: 44,
  },
  etichette: { flexDirection: "row", flexWrap: "wrap", gap: spazio.s },
  tag: {
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
    justifyContent: "center",
  },
  tagTesto: { fontSize: 13, fontWeight: "700" },
  note: { fontSize: 15, lineHeight: 21 },
});
