"""Paint the workshop's tileable surfaces: walnut, brass, paper, iron, cork and the smudges on glass.

Everything is synthesised from seeded noise, so there are no third-party images to license.
Needs numpy and Pillow (development only). Run: python scripts/make_workshop_textures.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "dist" / "workshop" / "textures"
N = 1024
rng = np.random.default_rng(1847)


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
    if size != image.width:
        image = image.resize((size, size), Image.LANCZOS)
    image.save(OUT / name, quality=quality)


def walnut(n=2048):
    """Growth rings, two knots, long fibres, open pores, medullary flecks, dents and a few old scratches."""
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    warp = 0.55 * noise(0.55, 0.16, n) + 0.12 * noise(0.2, 0.05, n) + 0.03 * noise(0.06, 0.012, n)
    for cx, cy, r in ((0.23, 0.31, 0.030), (0.74, 0.68, 0.022)):  # the grain flows around the knots
        dx, dy = (x - cx + 0.5) % 1 - 0.5, (y - cy + 0.5) % 1 - 0.5
        warp += 2.6 * np.exp(-(dx / (r * 3.6)) ** 2 - (dy / r) ** 2)
    phase = (y * 11 + warp) % 1
    ring = phase ** 1.8 * np.clip((1 - phase) * 7, 0, 1)
    fibre, fine = noise(0.12, 0.0016, n), noise(0.05, 0.0007, n)
    pores = np.clip(noise(0.022, 0.0009, n) - 1.45, 0, 1.4)
    fleck = np.clip(noise(0.018, 0.0022, n) - 1.9, 0, 1)
    blotch = noise(0.3, 0.2, n)
    dents = np.clip(noise(0.012, 0.012, n) - 2.6, 0, 1)
    scratch = np.clip(noise(0.16, 0.0009, n) - 2.9, 0, 1) + np.clip(noise(0.0009, 0.05, n) - 3.1, 0, 1)
    tone = 0.52 - 0.32 * ring + 0.05 * fibre + 0.03 * fine + 0.07 * blotch - 0.26 * pores + 0.12 * fleck - 0.25 * dents + 0.10 * scratch
    rgb = ramp(tone, [(0, (34, 17, 9)), (0.3, (84, 46, 24)), (0.55, (134, 80, 43)), (0.8, (176, 116, 66)), (1, (206, 150, 94))])
    rgb *= (1 + 0.05 * noise(0.4, 0.05, n))[..., None] * np.array([1, 0.99, 0.95])
    height = 0.30 * tone + 0.03 * fibre + 0.015 * fine - 0.40 * pores - 0.9 * dents - 0.35 * scratch
    save("walnut.jpg", rgb, n, 84)
    save("walnut-normal.jpg", normal(height, 5.0), n, 84)
    save("walnut-rough.jpg", np.repeat(np.clip(0.58 + 0.16 * pores - 0.14 * tone + 0.035 * blotch + 0.3 * scratch + 0.2 * dents, 0, 1)[..., None], 3, -1), 1024)


def brass():
    """Brushed and lacquered, with tarnish gathering in patches, verdigris in the pits and hairline scratches."""
    tarnish = noise(0.16, 0.16) * 0.55 + noise(0.05, 0.05) * 0.35 + noise(0.012, 0.012) * 0.15
    brushed = noise(0.10, 0.0012)
    hair = np.clip(noise(0.10, 0.0012) - 2.3, 0, 1) + np.clip(noise(0.0012, 0.07) - 2.6, 0, 1)
    pits = np.clip(noise(0.006, 0.006) - 2.7, 0, 1)
    bloom = np.clip(noise(0.03, 0.03) - 1.7, 0, 1)
    old = np.clip(tarnish * 0.26 + 0.24, 0, 1)[..., None]
    rgb = np.array([240, 196, 116]) / 255 * (1 - old) + np.array([178, 126, 62]) / 255 * old
    rgb = rgb * (1 + 0.012 * brushed + 0.10 * hair - 0.35 * pits)[..., None]
    rgb = rgb * (1 - 0.35 * bloom[..., None]) + np.array([92, 122, 92]) / 255 * 0.30 * bloom[..., None]
    save("brass.jpg", rgb, 1024, 84)
    save("brass-rough.jpg", np.repeat(np.clip(0.30 + 0.09 * tarnish + 0.016 * brushed + 0.35 * pits + 0.25 * bloom - 0.08 * hair, 0.12, 0.9)[..., None], 3, -1), 512)
    save("brass-normal.jpg", normal(0.010 * brushed + 0.09 * hair - 0.24 * pits + 0.02 * tarnish, 3.0), 1024, 84)


def iron():
    """Hammered: every pixel belongs to the nearest hammer blow, a shallow bowl with a crisp ridge between neighbours."""
    n, cells = 512, 13
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n * cells
    jitter = rng.random((cells, cells, 2)).astype(np.float32) * 0.7 + 0.15
    near = np.full((n, n), 9.0, np.float32)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            cy, cx = y.astype(int) + oy, x.astype(int) + ox
            point = jitter[cy % cells, cx % cells]
            near = np.minimum(near, (cx + point[..., 0] - x) ** 2 + (cy + point[..., 1] - y) ** 2)
    rust, grit = noise(0.1, 0.1, n), noise(0.004, 0.004, n)
    save("iron-normal.jpg", normal(near * 1.1 + 0.02 * grit, 5.0), n, 88)
    rgb = np.array([118, 114, 112]) / 255 * (1 + 0.05 * grit + 0.25 * np.clip(near, 0, 1))[..., None]
    patch = np.clip(rust - 1.1, 0, 1)[..., None] * 0.6
    save("iron.jpg", rgb * (1 - patch) + np.array([128, 74, 44]) / 255 * patch, n)


def cork():
    n = 512
    grain, lump = noise(0.012, 0.009, n), noise(0.035, 0.03, n)
    holes = np.clip(noise(0.014, 0.008, n) - 1.5, 0, 1)
    tone = 0.55 + 0.10 * grain + 0.10 * lump - 0.7 * holes
    save("cork.jpg", ramp(tone, [(0, (70, 40, 20)), (0.4, (164, 110, 62)), (0.7, (206, 156, 100)), (1, (232, 192, 140))]), n)
    save("cork-normal.jpg", normal(0.3 * tone, 7.0), n, 88)


def smudge():
    """Roughness of handled glass: wiped streaks, a few fingerprints, dust specks. Dark is clean."""
    n = 512
    y, x = np.mgrid[0:n, 0:n].astype(np.float32) / n
    film = np.clip(noise(0.14, 0.05, n) * 0.5 + noise(0.03, 0.008, n) * 0.3, 0, 2) * 0.22
    for _ in range(7):
        cx, cy, turn = rng.random(3)
        dx, dy = (x - cx + 0.5) % 1 - 0.5, (y - cy + 0.5) % 1 - 0.5
        u, v = dx * np.cos(turn * 6) - dy * np.sin(turn * 6), dx * np.sin(turn * 6) + dy * np.cos(turn * 6)
        oval = np.exp(-((u / 0.035) ** 2 + (v / 0.050) ** 2) ** 2)
        film += oval * (0.22 + 0.22 * np.sin(np.hypot(u, v * 0.7 + 0.01) * 900))
    save("smudge.jpg", np.repeat(np.clip(0.10 + film + 0.5 * np.clip(noise(0.003, 0.003, n) - 2.6, 0, 1), 0, 1)[..., None], 3, -1), n)


def paper():
    fibre = noise(0.012, 0.003) * 0.5 + noise(0.003, 0.012) * 0.5
    stain = noise(0.22, 0.22)
    crease = np.exp(-(noise(0.18, 0.18) / 0.035) ** 2) * np.clip(noise(0.1, 0.1), 0, 1)
    speck = np.clip(noise(0.0035, 0.0035) - 2.9, 0, 1)
    rgb = np.array([246, 232, 200]) / 255 * (1 + 0.012 * fibre + 0.022 * stain - 0.35 * speck - 0.05 * crease)[..., None]
    rgb[..., 2] *= 1 - 0.03 * np.clip(stain, 0, 2)
    save("paper.jpg", rgb, 1024, 84)
    save("paper-normal.jpg", normal(0.10 * fibre - 0.5 * crease + 0.3 * stain, 2.0), 1024, 84)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    walnut(), brass(), iron(), cork(), smudge(), paper()
    for path in sorted(OUT.iterdir()):
        print(path.name, path.stat().st_size)
