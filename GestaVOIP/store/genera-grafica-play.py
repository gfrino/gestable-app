#!/usr/bin/env python3
"""
Immagini della scheda Google Play, dall'icona G dell'app (assets/icona-gestable.png):
- icona ad alta risoluzione 512×512 (Google la vuole uguale all'icona installata)
- grafica in primo piano 1024×500 con nome GestABLE

Uso: python3 store/genera-grafica-play.py   (scrive in store/play/)
"""

import os
from PIL import Image, ImageDraw, ImageFont

QUI = os.path.dirname(os.path.abspath(__file__))
RADICE = os.path.dirname(QUI)
USCITA = os.path.join(QUI, 'play')
SF = '/System/Library/Fonts/SFNS.ttf'

FONDO = (13, 16, 23)
MAGENTA = (179, 58, 126)
TESTO = (255, 255, 255)
TESTO2 = (208, 212, 226)


def font(peso, dim):
    f = ImageFont.truetype(SF, dim)
    f.set_variation_by_name(peso)
    return f


def main():
    g = Image.open(os.path.join(RADICE, 'assets', 'icona-gestable.png')).convert('RGBA')
    g.resize((512, 512), Image.LANCZOS).save(os.path.join(USCITA, 'icona-512.png'), optimize=True)

    img = Image.new('RGB', (1024, 500), FONDO)
    lato = 300
    x0, y0 = 90, 100
    maschera = Image.new('L', (lato, lato), 0)
    ImageDraw.Draw(maschera).rounded_rectangle([0, 0, lato - 1, lato - 1], radius=68, fill=255)
    img.paste(g.convert('RGB').resize((lato, lato), Image.LANCZOS), (x0, y0), maschera)

    d = ImageDraw.Draw(img)
    x = 452
    d.text((x, 210), 'GestABLE', font=font('Heavy', 92), fill=TESTO, anchor='ls')
    d.rounded_rectangle([x, 250, x + 100, 258], radius=4, fill=MAGENTA)
    d.text((x, 325), 'Odoo e telefono', font=font('Regular', 40), fill=TESTO2, anchor='ls')
    d.text((x, 377), 'in tasca', font=font('Regular', 40), fill=TESTO2, anchor='ls')
    img.save(os.path.join(USCITA, 'grafica-1024x500.png'), optimize=True)


if __name__ == '__main__':
    main()
