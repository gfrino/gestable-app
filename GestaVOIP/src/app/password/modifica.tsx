/**
 * Nuova password o modifica (parametro `id`): nome, cassetta (solo quelle in
 * cui l'utente puo' scrivere), utente, password (con «Genera», che la chiede a
 * Odoo), sito, email e telefono. In modifica la password resta quella di
 * prima se il campo e' vuoto: non la si scarica solo per aprire il modulo.
 * Odoo la cifra con la chiave della cassetta.
 */

import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { t } from "../../i18n";
import {
  cassette,
  dettaglioPassword,
  generaPassword,
  salvaPassword,
  type Cassetta,
} from "../../odoo/password";
import { Caricamento } from "../../ui/Caricamento";
import { Pulsante } from "../../ui/Pulsante";
import { SceltaElenco } from "../../ui/SceltaElenco";
import { Testata } from "../../ui/Testata";
import { raggio, spazio, useColori } from "../../ui/tema";
import { useApp } from "../../voip/Contesto";

export default function ModificaPassword() {
  const c = useColori();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; cassetta?: string }>();
  const id = Number(params.id) || 0;
  const { sessione } = useApp();
  const server = sessione?.server || "";
  const uid = sessione?.utente.uid || 0;

  const [pronto, setPronto] = useState(!id);
  const [scrivibili, setScrivibili] = useState<Cassetta[]>([]);
  const [nome, setNome] = useState("");
  const [cassettaId, setCassettaId] = useState<number | null>(
    Number(params.cassetta) || null,
  );
  const [utente, setUtente] = useState("");
  const [password, setPassword] = useState("");
  const [vedi, setVedi] = useState(false);
  const [url, setUrl] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [sceltaCassetta, setSceltaCassetta] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [occupato, setOccupato] = useState(false);

  useEffect(() => {
    if (!server || !uid) return;
    cassette(server, uid)
      .then((cs) => {
        const w = cs.filter((x) => x.scrittura);
        setScrivibili(w);
        // Una sola cassetta: e' quella.
        setCassettaId((x) => x ?? (w.length === 1 ? w[0].id : null));
      })
      .catch(() => undefined);
    if (id) {
      dettaglioPassword(server, uid, id)
        .then((d) => {
          if (d) {
            setNome(d.nome);
            setCassettaId(d.cassettaId);
            setUtente(d.utente);
            setUrl(d.url);
            setEmail(d.email);
            setTelefono(d.telefono);
          }
          setPronto(true);
        })
        .catch((e) => {
          Alert.alert(
            t("password.nonTrovata"),
            e instanceof Error ? e.message : String(e),
          );
          router.back();
        });
    }
  }, [server, uid, id, router]);

  async function genera() {
    setGenerando(true);
    try {
      setPassword(await generaPassword(server));
      setVedi(true);
    } catch (e) {
      Alert.alert(
        t("password.nonSalvata"),
        e instanceof Error ? e.message : String(e),
      );
    } finally {
      setGenerando(false);
    }
  }

  async function salva() {
    if (!nome.trim()) {
      Alert.alert(t("password.nonSalvata"), t("password.scriviNome"));
      return;
    }
    if (!cassettaId) {
      Alert.alert(t("password.nonSalvata"), t("password.scegliCassettaPrima"));
      return;
    }
    setOccupato(true);
    try {
      const nuovo = await salvaPassword(server, id || null, {
        nome,
        cassettaId,
        utente,
        // In modifica, vuoto = la password di prima.
        password: id && !password ? null : password,
        url,
        email,
        telefono,
      });
      setPassword("");
      if (id) {
        router.back();
      } else {
        router.replace({
          pathname: "/password/[id]",
          params: { id: String(nuovo) },
        });
      }
    } catch (e) {
      setOccupato(false);
      Alert.alert(
        t("password.nonSalvata"),
        e instanceof Error ? e.message : String(e),
      );
    }
  }

  const cassetta = scrivibili.find((x) => x.id === cassettaId);
  // In modifica la cassetta attuale si mostra anche se l'elenco non e' ancora arrivato.
  const nomeCassetta = cassetta?.nome || "";

  return (
    <SafeAreaView
      style={[s.pagina, { backgroundColor: c.sfondo }]}
      edges={["top", "left", "right"]}
    >
      <Testata
        titolo={id ? t("password.modificaTitolo") : t("password.nuova")}
      />
      {!pronto ? (
        <Caricamento style={{ marginTop: spazio.xxl }} />
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            contentContainerStyle={s.contenuto}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
          >
            <Text style={[s.etichetta, { color: c.testo2 }]}>
              {t("password.nome")}
            </Text>
            <TextInput
              value={nome}
              onChangeText={setNome}
              placeholder={t("password.nomeEsempio")}
              placeholderTextColor={c.testo3}
              autoFocus={!id}
              style={[
                s.input,
                {
                  color: c.testo,
                  backgroundColor: c.superficie,
                  borderColor: c.bordo,
                },
              ]}
            />

            <View
              style={[
                s.gruppo,
                { backgroundColor: c.superficie, borderColor: c.bordo },
              ]}
            >
              <Pressable
                onPress={() => setSceltaCassetta(true)}
                style={s.riga}
                accessibilityRole="button"
              >
                <Text
                  style={[s.rigaEtichetta, { color: c.testo }]}
                  numberOfLines={1}
                >
                  {t("password.cassetta")}
                </Text>
                <Text
                  style={[
                    s.rigaValore,
                    {
                      color: nomeCassetta ? c.testo : c.testo3,
                      flex: 1,
                      textAlign: "right",
                    },
                  ]}
                  numberOfLines={1}
                >
                  {nomeCassetta || t("password.scegliCassetta")}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={c.testo3} />
              </Pressable>
            </View>

            <View
              style={[
                s.gruppo,
                { backgroundColor: c.superficie, borderColor: c.bordo },
              ]}
            >
              <Riga etichetta={t("password.utente")}>
                <Campo
                  value={utente}
                  onChangeText={setUtente}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="username"
                />
              </Riga>
              <Riga etichetta={t("password.password")} ultima>
                <Campo
                  value={password}
                  onChangeText={setPassword}
                  placeholder={id ? t("password.lasciaVuota") : ""}
                  secureTextEntry={!vedi}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                  style={
                    Platform.OS === "ios" && vedi
                      ? { fontFamily: "Menlo" }
                      : undefined
                  }
                />
                <Pressable
                  onPress={() => setVedi((v) => !v)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={
                    vedi ? t("password.nascondi") : t("password.mostra")
                  }
                >
                  <Ionicons
                    name={vedi ? "eye-off-outline" : "eye-outline"}
                    size={22}
                    color={c.primario}
                  />
                </Pressable>
              </Riga>
            </View>
            <Pressable
              onPress={() => void genera()}
              disabled={generando}
              style={({ pressed }) => [
                s.genera,
                {
                  backgroundColor: c.primarioTenue,
                  opacity: pressed || generando ? 0.7 : 1,
                },
              ]}
              accessibilityRole="button"
            >
              <Ionicons name="sparkles" size={18} color={c.primario} />
              <Text
                style={[s.generaTesto, { color: c.primario }]}
                numberOfLines={1}
              >
                {id
                  ? `${t("password.genera")} · ${t("password.nuovaPassword")}`
                  : t("password.genera")}
              </Text>
            </Pressable>

            <View
              style={[
                s.gruppo,
                { backgroundColor: c.superficie, borderColor: c.bordo },
              ]}
            >
              <Riga etichetta={t("password.sito")}>
                <Campo
                  value={url}
                  onChangeText={setUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="https://"
                />
              </Riga>
              <Riga etichetta={t("password.email")}>
                <Campo
                  value={email}
                  onChangeText={setEmail}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                />
              </Riga>
              <Riga etichetta={t("password.telefono")} ultima>
                <Campo
                  value={telefono}
                  onChangeText={setTelefono}
                  keyboardType="phone-pad"
                />
              </Riga>
            </View>

            <View style={{ height: spazio.m }} />
            <Pulsante
              testo={id ? t("password.salva") : t("password.crea")}
              occupato={occupato}
              onPress={() => void salva()}
            />
          </ScrollView>
        </KeyboardAvoidingView>
      )}

      <SceltaElenco
        aperto={sceltaCassetta}
        titolo={t("password.cassetta")}
        voci={scrivibili.map((x) => ({ id: x.id, nome: x.nome }))}
        scelte={cassettaId ? [cassettaId] : []}
        chiudi={() => setSceltaCassetta(false)}
        scegli={(ids) => ids[0] && setCassettaId(ids[0])}
      />
    </SafeAreaView>
  );
}

function Riga({
  etichetta,
  ultima,
  children,
}: {
  etichetta: string;
  ultima?: boolean;
  children: ReactNode;
}) {
  const c = useColori();
  return (
    <View
      style={[
        s.riga,
        !ultima && {
          borderBottomColor: c.bordo,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <Text style={[s.rigaEtichetta, { color: c.testo }]} numberOfLines={1}>
        {etichetta}
      </Text>
      {children}
    </View>
  );
}

function Campo(props: TextInputProps) {
  const c = useColori();
  return (
    <TextInput
      placeholderTextColor={c.testo3}
      {...props}
      style={[s.campo, { color: c.testo }, props.style]}
    />
  );
}

const s = StyleSheet.create({
  pagina: { flex: 1 },
  contenuto: {
    padding: spazio.l,
    paddingBottom: spazio.xxl * 2,
    gap: spazio.s,
  },
  etichetta: { fontSize: 14, fontWeight: "600", marginTop: spazio.s },
  input: {
    fontSize: 17,
    padding: spazio.m,
    borderRadius: raggio.m,
    borderWidth: StyleSheet.hairlineWidth,
  },
  gruppo: {
    borderRadius: raggio.l,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spazio.m,
    marginTop: spazio.m,
  },
  riga: {
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.s,
    minHeight: 52,
  },
  rigaEtichetta: { fontSize: 16, width: 100 },
  rigaValore: { fontSize: 16, fontWeight: "600" },
  campo: {
    flex: 1,
    fontSize: 16,
    fontWeight: "600",
    textAlign: "right",
    paddingVertical: 12,
  },
  genera: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spazio.s,
    height: 44,
    borderRadius: raggio.m,
    marginTop: spazio.s,
  },
  generaTesto: { fontSize: 16, fontWeight: "700" },
});
