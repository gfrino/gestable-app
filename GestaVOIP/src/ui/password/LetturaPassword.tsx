/**
 * Lettura di una password da Odoo, con la seconda password della cassetta
 * quando serve: `leggi()` torna la password, o null se l'utente rinuncia.
 * Il foglio per la password della cassetta lo mette in pagina `foglio`.
 * Breve avviso in basso («Password copiata»): `Avviso`.
 */

import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { t } from "../../i18n";
import {
  CassettaChiusa,
  entraCassetta,
  leggiPassword,
} from "../../odoo/password";
import { Foglio } from "../Foglio";
import { Pulsante } from "../Pulsante";
import { raggio, spazio, useColori } from "../tema";

type Richiesta = {
  id: number;
  cassettaId: number;
  cassetta: string;
  fine: (x: string | null) => void;
};

export function useLetturaPassword(server: string) {
  const [richiesta, setRichiesta] = useState<Richiesta | null>(null);

  async function leggi(
    id: number,
    cassettaId: number | null,
    cassetta: string,
  ): Promise<string | null> {
    try {
      return await leggiPassword(server, id, cassettaId);
    } catch (e) {
      if (e instanceof CassettaChiusa && cassettaId) {
        return new Promise<string | null>((fine) =>
          setRichiesta({ id, cassettaId, cassetta, fine }),
        );
      }
      throw e;
    }
  }

  // Chiave nuova a ogni richiesta: il campo riparte vuoto, la password della cassetta non resta in memoria.
  const foglio = (
    <EntraCassetta
      key={richiesta ? `${richiesta.id}-${richiesta.cassettaId}` : "chiuso"}
      server={server}
      richiesta={richiesta}
      chiudi={(x) => {
        richiesta?.fine(x);
        setRichiesta(null);
      }}
    />
  );
  return { leggi, foglio };
}

function EntraCassetta({
  server,
  richiesta,
  chiudi,
}: {
  server: string;
  richiesta: Richiesta | null;
  chiudi: (x: string | null) => void;
}) {
  const c = useColori();
  const [testo, setTesto] = useState("");
  const [errore, setErrore] = useState("");
  const [occupato, setOccupato] = useState(false);

  async function entra() {
    if (!richiesta || !testo) {
      return;
    }
    setOccupato(true);
    setErrore("");
    try {
      if (!(await entraCassetta(server, richiesta.cassettaId, testo))) {
        setErrore(t("password.cassettaErrata"));
        setOccupato(false);
        return;
      }
      setTesto("");
      chiudi(await leggiPassword(server, richiesta.id, richiesta.cassettaId));
    } catch (e) {
      setOccupato(false);
      setErrore(
        e instanceof CassettaChiusa
          ? t("password.cassettaErrata")
          : e instanceof Error
            ? e.message
            : String(e),
      );
    }
  }

  return (
    <Foglio
      aperto={!!richiesta}
      titolo={t("password.cassettaProtetta")}
      chiudi={() => chiudi(null)}
      fatto={t("comune.annulla")}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={s.contenuto}>
          <View style={[s.lucchetto, { backgroundColor: c.primarioTenue }]}>
            <Ionicons name="lock-closed" size={30} color={c.primario} />
          </View>
          <Text style={[s.spiega, { color: c.testo2 }]}>
            {t("password.cassettaProtettaTesto", {
              cassetta: richiesta?.cassetta || "",
            })}
          </Text>
          <TextInput
            value={testo}
            onChangeText={setTesto}
            placeholder={t("password.passwordCassetta")}
            placeholderTextColor={c.testo3}
            secureTextEntry
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void entra()}
            style={[
              s.input,
              {
                color: c.testo,
                backgroundColor: c.superficie,
                borderColor: errore ? c.rosso : c.bordo,
              },
            ]}
          />
          {errore ? (
            <Text style={[s.errore, { color: c.rosso }]}>{errore}</Text>
          ) : null}
          <Pulsante
            testo={t("password.entra")}
            occupato={occupato}
            onPress={() => void entra()}
          />
        </View>
      </KeyboardAvoidingView>
    </Foglio>
  );
}

/** Avviso breve in basso, che sparisce da solo. Cambiando `n` si riparte. */
export function Avviso({ testo, n }: { testo: string; n: number }) {
  const c = useColori();
  const [op] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!n) {
      return;
    }
    op.setValue(0);
    const a = Animated.sequence([
      Animated.timing(op, { toValue: 1, duration: 160, useNativeDriver: true }),
      Animated.delay(2200),
      Animated.timing(op, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]);
    a.start();
    return () => a.stop();
  }, [n, op]);
  if (!n) {
    return null;
  }
  return (
    <Animated.View
      pointerEvents="none"
      style={[s.avviso, { opacity: op, backgroundColor: c.testo }]}
      accessibilityLiveRegion="polite"
    >
      <Ionicons name="checkmark-circle" size={20} color={c.sfondo} />
      <Text style={[s.avvisoTesto, { color: c.sfondo }]} numberOfLines={2}>
        {testo}
      </Text>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  contenuto: { padding: spazio.l, gap: spazio.m, alignItems: "stretch" },
  lucchetto: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginTop: spazio.l,
  },
  spiega: { fontSize: 16, textAlign: "center", lineHeight: 22 },
  input: {
    fontSize: 17,
    padding: spazio.m,
    borderRadius: raggio.m,
    borderWidth: StyleSheet.hairlineWidth,
  },
  errore: { fontSize: 14, fontWeight: "600" },
  avviso: {
    position: "absolute",
    left: spazio.l,
    right: spazio.l,
    bottom: spazio.xxl,
    flexDirection: "row",
    alignItems: "center",
    gap: spazio.s,
    paddingHorizontal: spazio.l,
    paddingVertical: spazio.m,
    borderRadius: raggio.l,
  },
  avvisoTesto: { flex: 1, fontSize: 15, fontWeight: "600" },
});
