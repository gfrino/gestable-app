/**
 * Foglio «Firma del cliente»: il cliente firma col dito su un riquadro bianco,
 * con il suo nome sotto. La firma diventa un PNG e va nei campi standard del
 * preventivo (come la firma sul portale di Odoo, stampata nel PDF).
 *
 * Il riquadro e' un canvas in una WebView (react-native-webview c'e' gia'):
 * nessuna libreria nativa nuova.
 */

import { useRef, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { t } from '../../i18n'
import { Foglio } from '../Foglio'
import { Pulsante } from '../Pulsante'
import { raggio, spazio, useColori } from '../tema'

const PAGINA = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>html,body{margin:0;height:100%;background:#fff;overflow:hidden;touch-action:none}canvas{display:block;width:100%;height:100%}</style></head>
<body><canvas id="c"></canvas><script>
var c=document.getElementById('c'),x=c.getContext('2d'),r=window.devicePixelRatio||1,tratti=0,giu=false,ux=0,uy=0;
function misura(){c.width=c.clientWidth*r;c.height=c.clientHeight*r;x.scale(r,r);x.lineWidth=2.6;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#111';}
misura();
function p(e){var b=c.getBoundingClientRect(),t=e.touches?e.touches[0]:e;return[t.clientX-b.left,t.clientY-b.top];}
function inizio(e){e.preventDefault();giu=true;var q=p(e);ux=q[0];uy=q[1];x.beginPath();x.arc(ux,uy,1.2,0,7);x.fillStyle='#111';x.fill();}
function muovi(e){if(!giu)return;e.preventDefault();var q=p(e);x.beginPath();x.moveTo(ux,uy);x.lineTo(q[0],q[1]);x.stroke();ux=q[0];uy=q[1];}
function fine(){if(giu){giu=false;tratti++;window.ReactNativeWebView.postMessage(JSON.stringify({tratti:tratti}));}}
c.addEventListener('touchstart',inizio,{passive:false});c.addEventListener('touchmove',muovi,{passive:false});c.addEventListener('touchend',fine);
c.addEventListener('mousedown',inizio);c.addEventListener('mousemove',muovi);window.addEventListener('mouseup',fine);
window.cancella=function(){x.clearRect(0,0,c.width,c.height);tratti=0;window.ReactNativeWebView.postMessage(JSON.stringify({tratti:0}));};
window.esporta=function(){window.ReactNativeWebView.postMessage(JSON.stringify({png:c.toDataURL('image/png').split(',')[1]}));};
</script></body></html>`

type Props = {
  aperto: boolean
  chiudi: () => void
  nomeCliente: string
  /** PNG in base64 e nome di chi ha firmato. */
  firmato: (png: string, nome: string) => Promise<void>
}

export function Firma({ aperto, chiudi, nomeCliente, firmato }: Props) {
  const c = useColori()
  const web = useRef<WebView>(null)
  const [nome, setNome] = useState(nomeCliente)
  const [tratti, setTratti] = useState(0)
  const [salvo, setSalvo] = useState(false)

  const [eraAperto, setEraAperto] = useState(aperto)
  if (aperto !== eraAperto) {
    setEraAperto(aperto)
    if (aperto) {
      setNome(nomeCliente)
      setTratti(0)
      setSalvo(false)
    }
  }

  async function messaggio(e: WebViewMessageEvent) {
    const dati = JSON.parse(e.nativeEvent.data) as { tratti?: number; png?: string }
    if (typeof dati.tratti === 'number') {
      setTratti(dati.tratti)
    }
    if (dati.png) {
      try {
        await firmato(dati.png, nome.trim() || nomeCliente)
      } finally {
        setSalvo(false)
      }
    }
  }

  return (
    <Foglio aperto={aperto} titolo={t('firma.titolo')} chiudi={chiudi} fatto={t('incasso.chiudi')}>
      <View style={s.contenuto}>
        <Text style={[s.spiega, { color: c.testo2 }]}>{t('firma.spiega')}</Text>
        <View style={[s.riquadro, { borderColor: c.bordo }]}>
          <WebView
            ref={web}
            source={{ html: PAGINA }}
            onMessage={(e) => void messaggio(e)}
            scrollEnabled={false}
            bounces={false}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={(r) => r.url === 'about:blank' || r.url.startsWith('data:')}
            style={{ backgroundColor: '#fff' }}
          />
          <View pointerEvents="none" style={s.linea}>
            <Text style={s.x}>✕</Text>
            <View style={s.lineaTratto} />
          </View>
        </View>
        <TextInput
          value={nome}
          onChangeText={setNome}
          placeholder={t('firma.nome')}
          placeholderTextColor={c.testo3}
          style={[s.campo, { color: c.testo, backgroundColor: c.superficie, borderColor: c.bordo }]}
          accessibilityLabel={t('firma.nome')}
          autoCapitalize="words"
        />
        <Pulsante
          testo={t('firma.salva')}
          occupato={salvo}
          onPress={() => {
            if (tratti === 0) {
              return
            }
            setSalvo(true)
            web.current?.injectJavaScript('window.esporta();true;')
          }}
        />
        <Pulsante testo={t('firma.cancella')} variante="tenue" onPress={() => web.current?.injectJavaScript('window.cancella();true;')} />
      </View>
    </Foglio>
  )
}

const s = StyleSheet.create({
  contenuto: { flex: 1, padding: spazio.l, gap: spazio.s },
  spiega: { fontSize: 15, lineHeight: 21 },
  riquadro: { height: 260, borderWidth: 1, borderRadius: raggio.l, overflow: 'hidden', backgroundColor: '#fff' },
  linea: { position: 'absolute', left: 20, right: 20, bottom: 48, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  x: { color: '#9AA0B4', fontSize: 18 },
  lineaTratto: { flex: 1, height: 1, backgroundColor: '#C9CDD9', marginBottom: 6 },
  campo: { borderWidth: 1, borderRadius: raggio.m, paddingHorizontal: spazio.l, minHeight: 50, fontSize: 17, marginTop: spazio.s },
})
