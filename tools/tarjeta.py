#!/usr/bin/env python3
"""Genera compartir.png: tarjeta con el icono, un QR y los pasos para instalar la app.
Uso:  python3 tools/tarjeta.py   (requiere: pip install qrcode pillow)"""
import glob
import os
import qrcode
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
URL = 'https://diego-pronosticos.github.io/Pizarra-/instalar.html'
ICON = os.path.join(ROOT, 'icons', 'pz2-512.png')


def font(size, bold=True):
    cands = glob.glob('/usr/share/fonts/**/*.ttf', recursive=True)
    for p in (['DejaVuSans-Bold.ttf', 'LiberationSans-Bold.ttf'] if bold else ['DejaVuSans.ttf', 'LiberationSans-Regular.ttf']):
        for c in cands:
            if c.endswith('/' + p):
                return ImageFont.truetype(c, size)
    return ImageFont.load_default()


W, H = 1080, 1500
img = Image.new('RGBA', (W, H), (7, 11, 20, 255))
glow = Image.new('RGBA', (W, H), (0, 0, 0, 0)); gd = ImageDraw.Draw(glow)
for r in (700, 520, 360):
    gd.ellipse([W - r, -r * 0.6, W + r, r * 1.0], fill=(106, 76, 255, 40))
img = Image.alpha_composite(img, glow)
d = ImageDraw.Draw(img)
icon = Image.open(ICON).convert('RGBA').resize((240, 240), Image.LANCZOS); img.alpha_composite(icon, (80, 90))
d.text((350, 105), 'PIZARRA DE', font=font(64), fill=(255, 255, 255))
d.text((350, 180), 'PRONÓSTICOS', font=font(64), fill=(255, 255, 255))
d.text((352, 268), 'Fútbol · NFL · NBA · y más', font=font(34, False), fill=(201, 211, 232))
y = 390
for line in ['Probabilidad real de cada apuesta', 'y de tus combos, cuota justa y', 'acierto comprobado. Gratis.']:
    d.text((80, y), line, font=font(42, False), fill=(234, 240, 250)); y += 58
qr = qrcode.QRCode(border=2, box_size=12, error_correction=qrcode.constants.ERROR_CORRECT_M); qr.add_data(URL); qr.make(fit=True)
q = qr.make_image(fill_color='black', back_color='white').convert('RGBA').resize((440, 440), Image.NEAREST)
qx, qy = 80, 600
d.rounded_rectangle([qx - 16, qy - 16, qx + 456, qy + 456], radius=28, fill=(255, 255, 255)); img.alpha_composite(q, (qx, qy))
d.text((qx, qy + 476), 'Escanea para instalarla', font=font(34), fill=(245, 196, 81))
sx, sy = 580, 610
d.text((sx, sy), 'CÓMO INSTALARLA', font=font(36), fill=(34, 166, 232)); sy += 64
for title, ls in (('iPhone (Safari)', ['Abre el enlace en Safari', 'Pulsa Compartir ⬆', '"Añadir a pantalla', 'de inicio"']),
                  ('Android (Chrome)', ['Abre el enlace', 'Pulsa "Instalar app"', 'o menú ⋮ → Instalar'])):
    d.text((sx, sy), title, font=font(34), fill=(255, 255, 255)); sy += 48
    for l in ls:
        d.text((sx, sy), l, font=font(30, False), fill=(201, 211, 232)); sy += 42
    sy += 26
d.rounded_rectangle([60, 1150, W - 60, 1250], radius=24, fill=(22, 32, 58))
d.text((W / 2, 1200), URL.replace('https://', '').replace('instalar.html', ''), font=font(38), fill=(255, 255, 255), anchor='mm')
d.text((W / 2, 1320), 'Herramienta de análisis: no recibe dinero ni apuesta por nadie.', font=font(28, False), fill=(147, 160, 184), anchor='mm')
d.text((W / 2, 1365), 'Solo para mayores de 18 años. Apuesta con responsabilidad.', font=font(28, False), fill=(147, 160, 184), anchor='mm')
bw = W - 160
d.rounded_rectangle([80, 1430, 80 + bw, 1446], radius=8, fill=(40, 52, 80)); d.rounded_rectangle([80, 1430, 80 + int(bw * .74), 1446], radius=8, fill=(245, 196, 81))
img.convert('RGB').save(os.path.join(ROOT, 'compartir.png'), optimize=True)
print('compartir.png generado')
