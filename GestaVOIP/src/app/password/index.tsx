/**
 * Passwords: le password di Odoo che l'utente puo' vedere, con la ricerca,
 * le preferite e una scheda per ogni cassetta. Accanto a ogni password il
 * tasto per copiarla al volo; toccando la riga si apre la scheda.
 *
 * Sul telefono resta solo il filtro scelto: elenchi e password no (si
 * rileggono ogni volta da Odoo).
 */

import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { t, tn } from "../../i18n";
import { leggi, scrivi } from "../../odoo/archivio";
import {
  cassette,
  elencoPassword,
  PAGINA_PASSWORD,
  type Cassetta,
  type FiltroPassword,
  type VocePassword,
} from "../../odoo/password";
import { Caricamento } from "../../ui/Caricamento";
import { copiaPossibile, copiaSegreta } from "../../ui/copia";
import { Avviso, useLetturaPassword } from "../../ui/password/LetturaPassword";
import { StatoVuoto } from "../../ui/StatoVuoto";
import { Testata } from "../../ui/Testata";
import { raggio, spazio, useColori } from "../../ui/tema";
import { useApp } from "../../voip/Contesto";

const CHIAVE_FILTRO = "password-filtro";

export default function SchermataPassword() {
  const c = useColori();
  const router = useRouter();
  const { sessione } = useApp();
  const server = sessione?.server || "";
  const uid = sessione?.utente.uid || 0;
  const [filtro, setFiltro] = useState<FiltroPassword>(
    () => leggi<FiltroPassword>(server, uid, CHIAVE_FILTRO) ?? "tutte",
  );
  const [elencoCassette, setElencoCassette] = useState<Cassetta[] | null>(null);
  const [cercato, setCercato] = useState("");
  const [testo, setTesto] = useState("");
  const [lista, setLista] = useState<VocePassword[] | null>(null);
  const [finite, setFinite] = useState(false);
  const [altre, setAltre] = useState(false);
  const [errore, setErrore] = useState("");
  const [ricarica, setRicarica] = useState(false);
  const [avviso, setAvviso] = useState(0);
  const richiesta = useRef(0);
  const { leggi: leggiPw, foglio } = useLetturaPassword(server);

  const aggiorna = useCallback(async () => {
    if (!server || !uid) {
      return;
    }
    const n = ++richiesta.current;
    try {
      const [cs, r] = await Promise.all([
        cassette(server, uid),
        elencoPassword(server, uid, filtro, testo),
      ]);
      if (n !== richiesta.current) {
        return;
      }
      setElencoCassette(cs);
      // Una cassetta che non c'e' piu' (accesso tolto): si torna a «Tutte».
      if (typeof filtro === "number" && !cs.some((x) => x.id === filtro)) {
        setFiltro("tutte");
        return;
      }
      setLista(r);
      setFinite(r.length < PAGINA_PASSWORD);
      setErrore("");
    } catch (e) {
      if (n === richiesta.current) {
        setErrore(e instanceof Error ? e.message : String(e));
      }
    }
  }, [server, uid, filtro, testo]);

  useFocusEffect(
    useCallback(() => {
      void aggiorna();
    }, [aggiorna]),
  );

  // La ricerca parte quando si smette di scrivere.
  useEffect(() => {
    const x = setTimeout(() => setTesto(cercato), 350);
    return () => clearTimeout(x);
  }, [cercato]);

  async function ancora() {
    if (finite || altre || !lista) {
      return;
    }
    setAltre(true);
    const n = richiesta.current;
    try {
      const r = await elencoPassword(server, uid, filtro, testo, lista.length);
      if (n === richiesta.current) {
        setLista([
          ...lista,
          ...r.filter((x) => !lista.some((y) => y.id === x.id)),
        ]);
        setFinite(r.length < PAGINA_PASSWORD);
      }
    } catch {
      // si riprova scorrendo
    } finally {
      setAltre(false);
    }
  }

  function cambia(f: FiltroPassword) {
    if (f === filtro) {
      return;
    }
    setFiltro(f);
    setLista(null);
    scrivi(server, uid, CHIAVE_FILTRO, f);
  }

  async function tiraGiu() {
    setRicarica(true);
    await aggiorna();
    setRicarica(false);
  }

  async function copiaAlVolo(v: VocePassword) {
    try {
      const pw = await leggiPw(v.id, v.cassettaId, v.cassetta);
      if (pw === null) {
        return;
      }
      if (!pw) {
        Alert.alert(v.nome, t("password.vuota"));
        return;
      }
      if (!(await copiaSegreta(pw))) {
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setAvviso((x) => x + 1);
    } catch (e) {
      Alert.alert(
        t("password.nonLetta"),
        e instanceof Error ? e.message : String(e),
      );
    }
  }

  const scrivibili = (elencoCassette || []).filter((x) => x.scrittura);
  const schede: {
    chiave: string;
    filtro: FiltroPassword;
    nome: string;
    icona?: keyof typeof Ionicons.glyphMap;
  }[] = [
    {
      chiave: "preferite",
      filtro: "preferite",
      nome: t("password.preferite"),
      icona: "star",
    },
    { chiave: "tutte", filtro: "tutte", nome: t("password.tutte") },
    ...(elencoCassette || []).map((x) => ({
      chiave: `c${x.id}`,
      filtro: x.id as FiltroPassword,
      nome: x.nome,
      icona: x.protetta ? ("lock-closed" as const) : undefined,
    })),
  ];
  const contaFiltro =
    filtro === "tutte"
      ? (elencoCassette || []).reduce((n, x) => n + x.conta, 0)
      : typeof filtro === "number"
        ? elencoCassette?.find((x) => x.id === filtro)?.conta
        : undefined;

  return (
    <SafeAreaView
      style={[s.pagina, { backgroundColor: c.sfondo }]}
      edges={["top", "left", "right"]}
    >
      <Testata
        titolo={t("password.titolo")}
        sottotitolo={
          contaFiltro !== undefined && !testo
            ? tn("password.conta", contaFiltro)
            : undefined
        }
        destra={
          scrivibili.length ? (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/password/modifica",
                  params:
                    typeof filtro === "number" &&
                    scrivibili.some((x) => x.id === filtro)
                      ? { cassetta: String(filtro) }
                      : {},
                })
              }
              hitSlop={12}
              style={s.tasto}
              accessibilityRole="button"
              accessibilityLabel={t("password.nuova")}
            >
              <Ionicons name="add" size={30} color={c.primario} />
            </Pressable>
          ) : undefined
        }
      />

      <View
        style={[
          s.cerca,
          { backgroundColor: c.superficie, borderColor: c.bordo },
        ]}
      >
        <Ionicons name="search" size={18} color={c.testo3} />
        <TextInput
          value={cercato}
          onChangeText={setCercato}
          placeholder={t("password.cerca")}
          placeholderTextColor={c.testo3}
          style={[s.campo, { color: c.testo }]}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
        />
      </View>

      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.schede}
        >
          {schede.map((x) => {
            const attivo = x.filtro === filtro;
            return (
              <Pressable
                key={x.chiave}
                onPress={() => cambia(x.filtro)}
                style={[
                  s.scheda,
                  {
                    backgroundColor: attivo ? c.primario : c.superficie,
                    borderColor: attivo ? c.primario : c.bordo,
                  },
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: attivo }}
              >
                {x.icona ? (
                  <Ionicons
                    name={x.icona}
                    size={14}
                    color={
                      attivo
                        ? "#FFFFFF"
                        : x.icona === "star"
                          ? c.ambra
                          : c.testo2
                    }
                  />
                ) : null}
                <Text
                  style={[
                    s.schedaTesto,
                    { color: attivo ? "#FFFFFF" : c.testo },
                  ]}
                  numberOfLines={1}
                >
                  {x.nome}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {errore && !lista ? (
        <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
      ) : !lista ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : elencoCassette && !elencoCassette.length ? (
        <StatoVuoto
          icona="key-outline"
          titolo={t("password.nessunaCassetta")}
          testo={t("password.nessunaCassettaTesto")}
        />
      ) : (
        <FlatList
          data={lista}
          keyExtractor={(x) => String(x.id)}
          contentContainerStyle={{ paddingBottom: spazio.xxl * 2 }}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void ancora()}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            altre ? (
              <Caricamento
                dimensione={36}
                style={{ marginVertical: spazio.l }}
              />
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={ricarica}
              onRefresh={tiraGiu}
              tintColor={c.primario}
            />
          }
          ListEmptyComponent={
            testo ? (
              <StatoVuoto
                icona="search"
                titolo={t("password.nessunRisultato")}
              />
            ) : filtro === "preferite" ? (
              <StatoVuoto
                icona="star-outline"
                titolo={t("password.vuotoPreferite")}
                testo={t("password.vuotoPreferiteTesto")}
              />
            ) : (
              <StatoVuoto icona="key-outline" titolo={t("password.vuoto")} />
            )
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/password/[id]",
                  params: { id: String(item.id) },
                })
              }
              style={({ pressed }) => [
                s.riga,
                {
                  backgroundColor: pressed ? c.superficie2 : c.superficie,
                  borderColor: c.bordo,
                },
              ]}
              accessibilityRole="button"
            >
              <View style={[s.icona, { backgroundColor: c.primarioTenue }]}>
                <Ionicons name="key" size={18} color={c.primario} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={s.rigaTesta}>
                  <Text style={[s.nome, { color: c.testo }]} numberOfLines={1}>
                    {item.nome || "—"}
                  </Text>
                  {item.preferita ? (
                    <Ionicons name="star" size={14} color={c.ambra} />
                  ) : null}
                </View>
                <Text style={[s.sotto, { color: c.testo2 }]} numberOfLines={1}>
                  {[item.utente || item.email, item.partner]
                    .filter(Boolean)
                    .join(" · ") ||
                    item.url ||
                    " "}
                </Text>
                {filtro === "preferite" || filtro === "tutte" || testo ? (
                  <Text
                    style={[s.piccolo, { color: c.testo3 }]}
                    numberOfLines={1}
                  >
                    {item.cassetta}
                  </Text>
                ) : null}
              </View>
              {copiaPossibile ? (
                <Pressable
                  onPress={() => void copiaAlVolo(item)}
                  hitSlop={8}
                  style={({ pressed }) => [
                    s.copia,
                    {
                      backgroundColor: pressed
                        ? c.primarioTenue
                        : c.superficie2,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${t("password.copiaPassword")}: ${item.nome}`}
                >
                  <Ionicons name="copy-outline" size={20} color={c.primario} />
                </Pressable>
              ) : null}
            </Pressable>
          )}
        />
      )}

      <Avviso testo={t("password.copiata")} n={avviso} />
      {foglio}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  tasto: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  cerca: {
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.s,
    marginHorizontal: spazio.l,
    marginTop: spazio.xs,
    paddingHorizontal: spazio.m,
    borderRadius: raggio.m,
    borderWidth: StyleSheet.hairlineWidth,
  },
  campo: { flex: 1, fontSize: 16, paddingVertical: 10 },
  schede: {
    gap: spazio.s,
    paddingHorizontal: spazio.l,
    paddingVertical: spazio.m,
  },
  scheda: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  schedaTesto: { fontSize: 15, fontWeight: "600" },
  errore: {
    fontSize: 15,
    textAlign: "center",
    marginTop: spazio.xl,
    paddingHorizontal: spazio.xl,
  },
  riga: {
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.m,
    marginHorizontal: spazio.l,
    marginBottom: spazio.s,
    padding: spazio.m,
    borderRadius: raggio.l,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icona: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  rigaTesta: { flexDirection: "row", alignItems: "center", gap: 6 },
  nome: { flexShrink: 1, fontSize: 16, fontWeight: "700" },
  sotto: { fontSize: 14 },
  piccolo: { fontSize: 12, fontWeight: "600" },
  copia: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
