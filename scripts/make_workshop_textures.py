"""Paint the workshop's tileable surfaces: walnut, brass, paper.

Everything is synthesised from seeded noise, so there are no third-party images to license.
Needs numpy and Pillow (development only). Run: python scripts/make_workshop_textures.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "dist" / "workshop" / "textures"
N = 1024
rng = np.random.default_rng(1847)
Y, X = np.mgrid[0:N, 0:N].astype(np.float32) / N


def noise(lx, ly, n=N):
    """Periodic gaussian noise with feature size lx by ly (fractions of the tile), scaled to unit deviation."""
    fy, fx = np.fft.fftfreq(n)[:, None] * n, np.fft.rfftfreq(n)[None] * n
    f = np.fft.rfft2(rng.standard_normal((n, n))) * np.exp(-((fx * lx) ** 2 + (fy * ly) ** 2) * 4)
    v = np.fft.irfft2(f, (n, n))
    return ((v - v.mean()) / v.std()).astype(np.float32)


def normal(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    v = np.stack([-dx, dy, np.ones_like(dx)], -1)
    return v / np.linalg.norm(v, axis=-1, keepdims=True) * 0.5 + 0.5


def ramp(t, stops):
    t = np.clip(t, 0, 1)
    at = [s[0] for s in stops]
    return np.stack([np.interp(t, at, [s[1][c] for s in stops]) for c in range(3)], -1) / 255


def save(name, rgb, size=N, quality=86):
    image = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8))
    if size != N:
        image = image.resize((size, size), Image.LANCZOS)
    image.save(OUT / name, quality=quality)


def walnut():
    warp = 0.55 * noise(0.55, 0.16) + 0.12 * noise(0.2, 0.05)
    for cx, cy, r in ((0.23, 0.31, 0.030), (0.74, 0.68, 0.022)):  # two knots, grain flowing around them
        dx, dy = (X - cx + 0.5) % 1 - 0.5, (Y - cy + 0.5) % 1 - 0.5
        warp += 2.6 * np.exp(-(dx / (r * 3.6)) ** 2 - (dy / r) ** 2)
    phase = (Y * 9 + warp) % 1
    ring = phase ** 1.8 * np.clip((1 - phase) * 7, 0, 1)
    fibre = noise(0.12, 0.0016)
    pores = np.clip(noise(0.030, 0.0012) - 1.35, 0, 1.4)
    blotch = noise(0.3, 0.2)
    tone = 0.50 - 0.34 * ring + 0.075 * fibre + 0.08 * blotch - 0.22 * pores
    rgb = ramp(tone, [(0, (42, 22, 11)), (0.35, (92, 54, 29)), (0.6, (138, 86, 48)), (1, (190, 132, 80))])
    height = 0.35 * tone + 0.05 * fibre - 0.35 * pores
    save("walnut.jpg", rgb)
    save("walnut-normal.jpg", normal(height, 5.5), quality=90)
    save("walnut-rough.jpg", np.repeat((0.60 + 0.12 * pores - 0.10 * tone + 0.03 * blotch)[..., None], 3, -1), 512)


def brass():
    tarnish = noise(0.16, 0.16) * 0.6 + noise(0.05, 0.05) * 0.4
    brushed = noise(0.10, 0.0014)
    scratch = np.clip(noise(0.10, 0.0016) - 2.2, 0, 1) + np.clip(noise(0.0016, 0.07) - 2.5, 0, 1)
    pits = np.clip(noise(0.006, 0.006) - 2.7, 0, 1)
    old = np.clip(tarnish * 0.24 + 0.22, 0, 1)[..., None]
    rgb = np.array([236, 190, 108]) / 255 * (1 - old) + np.array([176, 124, 62]) / 255 * old
    rgb = rgb * (1 + 0.010 * brushed + 0.08 * scratch - 0.25 * pits)[..., None]
    save("brass.jpg", rgb, 512)
    save("brass-rough.jpg", np.repeat(np.clip(0.33 + 0.07 * tarnish + 0.012 * brushed + 0.3 * pits, 0.18, 0.8)[..., None], 3, -1), 512)
    save("brass-normal.jpg", normal(0.006 * brushed + 0.08 * scratch - 0.20 * pits, 3.0), 512, 90)


def paper():
    fibre = noise(0.012, 0.003) * 0.5 + noise(0.003, 0.012) * 0.5
    stain = noise(0.22, 0.22)
    speck = np.clip(noise(0.0035, 0.0035) - 2.9, 0, 1)
    rgb = np.array([246, 232, 200]) / 255 * (1 + 0.012 * fibre + 0.022 * stain - 0.35 * speck)[..., None]
    rgb[..., 2] *= 1 - 0.03 * np.clip(stain, 0, 2)
    save("paper.jpg", rgb, 512)
    save("paper-normal.jpg", normal(0.10 * fibre, 2.0), 512, 88)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    walnut(), brass(), paper()
    for path in sorted(OUT.iterdir()):
        print(path.name, path.stat().st_size)
