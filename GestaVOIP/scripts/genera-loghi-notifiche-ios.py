"""Loghi dei moduli per le notifiche iPhone (loghi/ios/modulo-*.png), dai loghi con fondo pieno.

Uso: python3 scripts/genera-loghi-notifiche-ios.py <cartella con i PNG a fondo pieno, simbolo al centro>

Ogni immagine e' una striscia trasparente 8:1 con a destra un quadrato dagli angoli tondi, che nella
notifica aperta sta sotto l'ora. Nella notifica chiusa iOS mostra solo il riquadro del logo (ritaglio in
NotificationService.swift, da cambiare insieme a CENTRO): il margine trasparente fa sembrare il logo piu'
piccolo dell'icona di GestABLE.
"""

import sys
from pathlib import Path

from PIL import Image, ImageDraw

ALTEZZA, LARGHEZZA, LOGO, RAGGIO = 200, 1600, 140, 32
CENTRO = 1476  # sotto l'ora
USCITA = Path(__file__).resolve().parent.parent / 'modules/gestable-nativo/loghi/ios'

maschera = Image.new('L', (LOGO * 4, LOGO * 4), 0)
ImageDraw.Draw(maschera).rounded_rectangle((0, 0, LOGO * 4 - 1, LOGO * 4 - 1), RAGGIO * 4, fill=255)
maschera = maschera.resize((LOGO, LOGO), Image.LANCZOS)

for file in sorted(Path(sys.argv[1]).glob('modulo-*.png')):
    fonte = Image.open(file).convert('RGB')
    lato = round(fonte.height * 0.8)
    x, y = (fonte.width - lato) // 2, (fonte.height - lato) // 2
    logo = fonte.crop((x, y, x + lato, y + lato)).resize((LOGO, LOGO), Image.LANCZOS)
    logo.putalpha(maschera)
    striscia = Image.new('RGBA', (LARGHEZZA, ALTEZZA), (0, 0, 0, 0))
    striscia.paste(logo, (CENTRO - LOGO // 2, (ALTEZZA - LOGO) // 2))
    striscia.save(USCITA / file.name, optimize=True)
