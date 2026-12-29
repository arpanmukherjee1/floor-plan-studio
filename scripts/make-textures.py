"""Draws the seamless texture sets the photo library lacks: clean marble, terrazzo, concrete and glazed tiles.

    python scripts/make-textures.py            needs numpy, pillow, scipy

Writes public/assets/textures/<set>/{diff,nor,rough}.jpg. Everything is generated, so there is no licence to track.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

N = 1024
OUT = Path(__file__).parent.parent / "public/assets/textures"
rng = np.random.default_rng(7)
Y, X = np.mgrid[0:N, 0:N] / N


def noise(scale, octaves=5, falloff=0.5):
    """Periodic fractal noise, zero mean, unit deviation. `scale` = features across the tile."""
    total = np.zeros((N, N))
    for o in range(octaves):
        f = scale * 2**o
        if f > N / 3:
            break
        total += falloff**o * normal(gaussian_filter(rng.standard_normal((N, N)), N / f / 3, mode="wrap"))
    return normal(total)


def normal(a):
    return (a - a.mean()) / a.std()


def warp(a, dx, dy):
    return map_coordinates(a, [(Y + dy) * N, (X + dx) * N], order=1, mode="grid-wrap")


def mix(a, b, t):
    return np.asarray(a, float) * (1 - t[..., None]) + np.asarray(b, float) * t[..., None]


def save(name, colour, height, rough, relief):
    """`height` in tile widths scaled by `relief`; colour 0..255; rough 0..1."""
    folder = OUT / name
    folder.mkdir(parents=True, exist_ok=True)
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * relief
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * relief
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    for file, data in [("diff", colour), ("nor", (n * 0.5 + 0.5) * 255), ("rough", np.repeat(rough[..., None], 3, 2) * 255)]:
        Image.fromarray(np.clip(data, 0, 255).astype("uint8")).save(folder / f"{file}.jpg", quality=88)


def veins(kx, ky, sharpness, wander, rough=0.62):
    """Wavering lines across the slab, `kx`, `ky` of them per tile, that thicken, thin out and vanish."""
    phase = kx * X + ky * Y + wander * (noise(2, 2) * 0.55 + noise(4, 7, rough) * 0.3)
    line = 1 - np.abs(np.sin(np.pi * phase))
    strength = np.clip(noise(3, 4) * 0.45 + 0.35, 0, 1)
    return np.clip(line, 0, 1) ** (sharpness / (0.35 + strength)) * strength


def marble():
    c = mix([240, 239, 236], [222, 223, 224], np.clip(noise(2, 7, 0.6) * 0.25 + 0.35, 0, 1))
    c = mix(c, [178, 181, 186], veins(1, 2, 4, 0.55) * 0.6)  # broad smoky bands
    c = mix(c, [138, 142, 149], veins(1, 2, 26, 0.55) * 0.8)
    c = mix(c, [120, 123, 130], veins(2, 3, 80, 0.5) * 0.8)
    c = mix(c, [160, 163, 168], veins(-1, 3, 70, 0.6) * 0.45)
    return c


def grid(columns, rows, grout, offset=0.0):
    """Tiles in running bond: (grout mask, bevel height, tile id)."""
    r = Y * rows
    row = np.floor(r)
    u = X * columns + np.where(row % 2 == 1, offset, 0)
    edge = np.minimum(np.minimum(u % 1, 1 - u % 1) / columns, np.minimum(r % 1, 1 - r % 1) / rows)
    mask = 1 - np.clip((edge - grout / 2) * N / 1.5 + 0.5, 0, 1)
    height = np.clip((edge - grout / 2) / 0.004, 0, 1) ** 0.5
    return mask, height, (np.floor(u) % columns) + row * columns


def glazed(name, columns, rows, grout, offset, colour, wobble):
    mask, height, ids = grid(columns, rows, grout, offset)
    tint = rng.normal(0, 2.2, int(ids.max()) + 1)[ids.astype(int)]
    c = np.asarray(colour, float) + tint[..., None] + noise(6, 4)[..., None] * 0.8
    c = mix(c, [186, 183, 177], mask)
    # each tile sits at its own slight angle, which breaks up reflections
    tx, ty = (rng.normal(0, 1, int(ids.max()) + 1)[ids.astype(int)] for _ in range(2))
    lean = (tx * ((X * columns) % 1) + ty * ((Y * rows) % 1)) * 0.03
    save(name, c, height + noise(columns, 2) * wobble + lean, 0.12 + mask * 0.75, 1.6)


def terrazzo():
    c = np.tile(np.array([226, 222, 214.0]), (N, N, 1)) + noise(60, 3)[..., None] * 2.5
    palette = np.array([[196, 190, 180], [150, 146, 140], [92, 90, 88], [186, 140, 112], [240, 238, 232], [122, 132, 126]], float)
    for count, size in [(260, 0.017), (900, 0.008), (2600, 0.0035)]:
        points = rng.random((count, 2))
        tiled = np.concatenate([points + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)])
        tree = cKDTree(tiled)
        jitter = np.stack([Y + noise(30, 2) * size * 0.1, X + noise(30, 2) * size * 0.1], -1)
        dist, idx = tree.query(jitter.reshape(-1, 2), k=2)
        gap = (dist[:, 1] - dist[:, 0]).reshape(N, N)
        idx = idx[:, 0].reshape(N, N) % count
        reach = size * (0.5 + rng.random(count))[idx]
        inside = np.clip(np.minimum(reach - dist[:, 0].reshape(N, N), gap * 0.7 - size * 0.12) * N + 0.5, 0, 1)
        c = mix(c, palette[rng.integers(0, len(palette), count)][idx], inside)
    save("terrazzo_white", c, noise(4, 2) * 0.05, 0.22 + 0.02 * noise(8, 3), 0.2)


def concrete():
    big, fine = noise(3, 6, 0.62), noise(40, 4)
    c = np.array([176, 175, 171.0]) + big[..., None] * 7 + fine[..., None] * 1.6
    pits = np.clip(noise(70, 2) - 2.6, 0, 1)
    c = mix(c, [120, 118, 114], pits)
    save("concrete_smooth", c, big * 0.05 - pits * 0.5, np.clip(0.48 + big * 0.05, 0, 1), 0.7)


def main():
    slab = marble()
    save("marble_white", slab, noise(3, 2) * 0.02, 0.14 + 0.015 * noise(6, 4), 0.2)
    mask, height, ids = grid(2, 2, 0.0016)
    tiles = slab.copy()
    for k in range(4):  # cut each tile from another part of the slab
        shifted = np.roll(np.rot90(slab, k), (k * 311, k * 173), (0, 1))
        tiles[ids == k] = shifted[ids == k]
    save("marble_tile_white", mix(tiles, [176, 174, 170], mask), height * 0.6, 0.12 + mask * 0.6, 1.2)
    glazed("metro_white", 6, 12, 0.0026, 0.5, [240, 239, 235], 0.10)
    glazed("square_white", 10, 10, 0.0026, 0, [236, 234, 229], 0.08)
    terrazzo()
    concrete()


main()
