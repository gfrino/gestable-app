"""Loghi dei moduli per le notifiche iPhone (loghi/ios/modulo-*.png), dai simboli SVG di Ionicons.

Uso: python3 scripts/genera-loghi-notifiche-ios.py <cartella svg di ionicons 7> (serve google-chrome)

Ogni immagine e' un quadrato con il logo al centro. Deve restare quadrata e quasi piena: per la notifica
chiusa iOS rimpicciolisce TUTTA l'immagine a circa 180 pixel, e solo dopo la ritaglia. Con una striscia
larga al logo restavano una quindicina di pixel, sgranati. Il margine trasparente fa sembrare il logo piu'
piccolo dell'icona di GestABLE. La notifica aperta la disegna plugins/notifiche-ios/NotificaAperta.swift.
"""

import re
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

LATO, LOGO, RAGGIO, SIMBOLO = 600, 420, 96, 326
USCITA = Path(__file__).resolve().parent.parent / 'modules/gestable-nativo/loghi/ios'
MODULI = {
    'whatsapp': ('logo-whatsapp', '#25D366'), 'chat': ('chatbubbles', '#7A4FB5'),
    'calendario': ('calendar', '#E8833A'), 'presenze': ('time', '#1C9C8C'),
    'helpdesk': ('help-buoy', '#2F7FD6'), 'crm': ('trending-up', '#C2417F'),
    'vendite': ('pricetags', '#D9534F'), 'acquisti': ('cart', '#5B6BC0'),
    'fatture': ('document-text', '#3F7D58'), 'pagamenti': ('card', '#3558A8'),
    'progetti': ('checkbox', '#8A6D3B'), 'spese': ('receipt', '#B8643C'),
    'ferie': ('airplane', '#2C9FC4'), 'magazzino': ('cube', '#6D5A4E'),
    'contatti': ('person', '#4A6572'),
}

maschera = Image.new('L', (LATO * 4, LATO * 4), 0)
bordo = (LATO - LOGO) * 2
ImageDraw.Draw(maschera).rounded_rectangle((bordo, bordo, LATO * 4 - bordo - 1, LATO * 4 - bordo - 1), RAGGIO * 4, fill=255)
maschera = maschera.resize((LATO, LATO), Image.LANCZOS)

html = '<meta charset="utf-8"><style>*{margin:0}svg{width:100%;height:100%;display:block;color:#fff}</style>'
for simbolo, colore in MODULI.values():
    svg = (Path(sys.argv[1]) / f'{simbolo}.svg').read_text()
    svg = re.sub('<svg ', '<svg fill="#fff" ', svg, count=1)
    html += (f'<div style="width:{LATO}px;height:{LATO}px;background:{colore};display:flex;align-items:center;'
             f'justify-content:center"><div style="width:{SIMBOLO}px;height:{SIMBOLO}px">{svg}</div></div>')

with tempfile.TemporaryDirectory() as cartella:
    pagina, foglio = Path(cartella) / 'loghi.html', Path(cartella) / 'loghi.png'
    pagina.write_text(html)
    subprocess.run(['google-chrome', '--headless', '--no-sandbox', '--hide-scrollbars', f'--screenshot={foglio}',
                    f'--window-size={LATO},{LATO * len(MODULI)}', pagina.as_uri()], check=True, capture_output=True)
    tutti = Image.open(foglio).convert('RGB')

for n, nome in enumerate(MODULI):
    logo = tutti.crop((0, LATO * n, LATO, LATO * (n + 1)))
    # Il colore resta anche sotto la trasparenza: rimpicciolendo, i bordi non diventano scuri.
    logo.putalpha(maschera)
    logo.save(USCITA / f'modulo-{nome}.png', optimize=True)
