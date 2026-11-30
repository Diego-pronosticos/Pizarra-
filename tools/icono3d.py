#!/usr/bin/env python3
"""Genera el icono de la Pizarra: cuatro balones realistas en 3D (fútbol, baloncesto,
fútbol americano y tenis) sobre el degradado de la marca.

Uso:  python3 tools/icono3d.py      (escribe los PNG en icons/)
"""
import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'icons')
LIGHT = np.array([-0.45, -0.6, 0.66]); LIGHT = LIGHT / np.linalg.norm(LIGHT)


def shade(tex, rx, ry, spec=0.55, gloss=28, amb=0.32):
    """Aplica luz a una textura plana (RGBA) como si fuera un elipsoide de semiejes rx, ry."""
    a = np.asarray(tex).astype(np.float32) / 255.0
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx + 0.5 - w / 2) / rx
    ny = (yy + 0.5 - h / 2) / ry
    r2 = nx * nx + ny * ny
    inside = r2 <= 1.0
    nz = np.sqrt(np.clip(1 - r2, 0, 1))
    lam = np.clip(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0, 1)
    # reflejo especular (Blinn-Phong)
    hv = LIGHT + np.array([0, 0, 1.0]); hv = hv / np.linalg.norm(hv)
    sp = np.clip(nx * hv[0] + ny * hv[1] + nz * hv[2], 0, 1) ** gloss * spec
    rim = (1 - nz) ** 3 * 0.18          # luz de borde suave
    light = amb + (1 - amb) * lam
    rgb = a[..., :3] * light[..., None] + sp[..., None] + rim[..., None] * np.array([0.55, 0.65, 1.0])
    rgb = np.clip(rgb, 0, 1)
    alpha = a[..., 3] * inside
    out = np.dstack([rgb, alpha])
    return Image.fromarray((out * 255).astype(np.uint8), 'RGBA')


def disc_mask(S, rx, ry):
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).ellipse([S / 2 - rx, S / 2 - ry, S / 2 + rx, S / 2 + ry], fill=255)
    return m


def soccer(S):
    R = S * 0.48
    t = Image.new('RGBA', (S, S), (245, 246, 250, 255)); d = ImageDraw.Draw(t); c = S / 2
    def pent(cx, cy, r, rot):
        return [(cx + r * math.cos(math.radians(rot + 72 * i)), cy + r * math.sin(math.radians(rot + 72 * i))) for i in range(5)]
    dark = (22, 24, 32, 255)
    d.polygon(pent(c, c, R * 0.30, -90), fill=dark)
    for i in range(5):
        ang = math.radians(-90 + 36 + 72 * i)
        cx, cy = c + R * 0.86 * math.cos(ang), c + R * 0.86 * math.sin(ang)
        d.polygon(pent(cx, cy, R * 0.30, -90 + 36 + 72 * i + 180), fill=dark)
    seam = (170, 175, 190, 255); w = max(2, int(S * 0.012))
    inner = pent(c, c, R * 0.30, -90)
    for i, (x, y) in enumerate(inner):
        ang = math.atan2(y - c, x - c)
        d.line([(x, y), (c + R * 0.62 * math.cos(ang), c + R * 0.62 * math.sin(ang))], fill=seam, width=w)
    t.putalpha(disc_mask(S, R, R))
    return shade(t, R, R, spec=0.6, gloss=30)


def basketball(S):
    R = S * 0.48
    t = Image.new('RGBA', (S, S), (233, 112, 38, 255)); d = ImageDraw.Draw(t); c = S / 2
    # granulado sutil
    rng = np.random.default_rng(7); n = rng.normal(0, 6, (S, S, 1))
    arr = np.clip(np.asarray(t).astype(np.float32) + np.concatenate([n, n * 0.7, n * 0.4, np.zeros_like(n)], 2), 0, 255).astype(np.uint8)
    t = Image.fromarray(arr, 'RGBA'); d = ImageDraw.Draw(t)
    k = (28, 18, 14, 255); w = max(3, int(S * 0.022))
    d.line([(c - R, c), (c + R, c)], fill=k, width=w)
    d.line([(c, c - R), (c, c + R)], fill=k, width=w)
    d.ellipse([c - R * 1.95, c - R * 1.25, c - R * 0.15, c + R * 1.25], outline=k, width=w)
    d.ellipse([c + R * 0.15, c - R * 1.25, c + R * 1.95, c + R * 1.25], outline=k, width=w)
    t.putalpha(disc_mask(S, R, R))
    return shade(t, R, R, spec=0.35, gloss=18)


def tennis(S):
    R = S * 0.46
    t = Image.new('RGBA', (S, S), (206, 226, 58, 255)); c = S / 2
    rng = np.random.default_rng(3); n = rng.normal(0, 9, (S, S, 1))   # fieltro
    arr = np.clip(np.asarray(t).astype(np.float32) + np.concatenate([n, n, n * 0.5, np.zeros_like(n)], 2), 0, 255).astype(np.uint8)
    t = Image.fromarray(arr, 'RGBA').filter(ImageFilter.GaussianBlur(0.8)); d = ImageDraw.Draw(t)
    wcol = (250, 250, 240, 255); w = max(3, int(S * 0.03))
    d.ellipse([c - R * 2.05, c - R * 1.1, c - R * 0.28, c + R * 1.1], outline=wcol, width=w)
    d.ellipse([c + R * 0.28, c - R * 1.1, c + R * 2.05, c + R * 1.1], outline=wcol, width=w)
    t.putalpha(disc_mask(S, R, R))
    return shade(t, R, R, spec=0.18, gloss=10, amb=0.36)


def football(S):
    rx, ry = S * 0.49, S * 0.29
    t = Image.new('RGBA', (S, S), (122, 62, 32, 255)); d = ImageDraw.Draw(t); c = S / 2
    rng = np.random.default_rng(5); n = rng.normal(0, 7, (S, S, 1))   # cuero
    arr = np.clip(np.asarray(t).astype(np.float32) + np.concatenate([n, n * 0.8, n * 0.6, np.zeros_like(n)], 2), 0, 255).astype(np.uint8)
    t = Image.fromarray(arr, 'RGBA'); d = ImageDraw.Draw(t)
    white = (248, 246, 240, 255); w = max(3, int(S * 0.022))
    # franjas blancas cerca de las puntas
    for s in (-1, 1):
        x = c + s * rx * 0.66
        d.line([(x, c - ry * 0.95), (x, c + ry * 0.95)], fill=white, width=int(w * 1.6))
    # costura y cordones
    d.line([(c - rx * 0.36, c - ry * 0.05), (c + rx * 0.36, c - ry * 0.05)], fill=white, width=w)
    for k in np.linspace(-0.28, 0.28, 6):
        x = c + rx * k
        d.line([(x, c - ry * 0.32), (x, c + ry * 0.22)], fill=white, width=int(w * 0.9))
    t.putalpha(disc_mask(S, rx, ry))
    img = shade(t, rx, ry, spec=0.45, gloss=22)
    return img.rotate(-32, resample=Image.BICUBIC)


def drop_shadow(ball, blur, offset, opacity=0.55):
    a = ball.split()[3].point(lambda v: int(v * opacity))
    sh = Image.new('RGBA', ball.size, (10, 6, 40, 0)); sh.putalpha(a)
    pad = blur * 3
    canvas = Image.new('RGBA', (ball.size[0] + pad * 2, ball.size[1] + pad * 2), (0, 0, 0, 0))
    canvas.alpha_composite(sh, (pad + offset[0], pad + offset[1]))
    return canvas.filter(ImageFilter.GaussianBlur(blur)), pad


def background(S, rounded):
    g = np.zeros((S, S, 4), np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    t = (xx + yy) / 2
    c1 = np.array([92, 58, 255]); c2 = np.array([16, 150, 230]); c3 = np.array([255, 92, 160])
    base = c1 * (1 - t[..., None]) + c2 * t[..., None]
    # toque de color cálido arriba a la derecha
    warm = np.exp(-(((xx - 0.95) ** 2) + ((yy - 0.05) ** 2)) / 0.09)[..., None]
    base = base * (1 - 0.35 * warm) + c3 * 0.35 * warm
    # viñeta y brillo superior
    vig = 1 - 0.28 * (((xx - 0.5) ** 2 + (yy - 0.5) ** 2) / 0.5)
    shine = 1 + 0.22 * np.exp(-((yy - 0.0) ** 2) / 0.05)
    rgb = np.clip(base * vig[..., None] * shine[..., None], 0, 255)
    g[..., :3] = rgb; g[..., 3] = 255
    img = Image.fromarray(g.astype(np.uint8), 'RGBA')
    m = Image.new('L', (S, S), 0); md = ImageDraw.Draw(m)
    if rounded:
        md.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    else:
        md.rectangle([0, 0, S, S], fill=255)
    img.putalpha(m)
    return img


def make(size, maskable=False, solid=False):
    S = size * 3
    img = background(S, rounded=not (maskable or solid))
    zone = 0.56 if maskable else 0.74
    cell = S * zone / 2
    off = (S - S * zone) / 2
    bs = int(cell * 0.80)                     # tamaño de cada balón: deja aire entre ellos y con los bordes
    pos = {'soccer': (0, 0), 'basket': (1, 0), 'football': (0, 1), 'tennis': (1, 1)}
    makers = {'soccer': soccer, 'basket': basketball, 'football': football, 'tennis': tennis}
    order = ['tennis', 'football', 'basket', 'soccer']   # el de fútbol queda delante
    for name in order:
        b = makers[name](bs)
        gx, gy = pos[name]
        cx = off + cell * (gx + 0.5); cy = off + cell * (gy + 0.5)
        sh, pad = drop_shadow(b, max(2, int(S * 0.018)), (int(S * 0.012), int(S * 0.022)))
        img.alpha_composite(sh, (int(cx - bs / 2 - pad), int(cy - bs / 2 - pad)))
        img.alpha_composite(b, (int(cx - bs / 2), int(cy - bs / 2)))
    img = img.resize((size, size), Image.LANCZOS)
    if solid:
        bg = Image.new('RGB', img.size, (92, 58, 255)); bg.paste(img, (0, 0), img); return bg
    return img


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for s in (192, 512):
        make(s).save(os.path.join(OUT, f'pz2-{s}.png'))
        make(s, maskable=True).save(os.path.join(OUT, f'pz2-maskable-{s}.png'))
    make(180, solid=True).save(os.path.join(OUT, 'pz2-apple-180.png'))
    print('iconos 3D generados en', os.path.normpath(OUT))
