"""Координаты LKS-92/LKS-2020 (Latvia TM) <-> широта и долгота, чтение shapefile, точка в полигоне."""
import math
import struct

_A, _F, _K, _LON0 = 6378137.0, 1 / 298.257222101, 0.9996, math.radians(24)
_E2 = _F * (2 - _F)
_EP2 = _E2 / (1 - _E2)
_E1 = (1 - math.sqrt(1 - _E2)) / (1 + math.sqrt(1 - _E2))
_M = 1 - _E2 / 4 - 3 * _E2**2 / 64 - 5 * _E2**3 / 256


def to_lks(lat, lon):
    """(широта, долгота) -> (восток, север) в метрах"""
    p, d = math.radians(lat), math.radians(lon) - _LON0
    s, c, t = math.sin(p), math.cos(p), math.tan(p) ** 2
    v, q, a = _A / math.sqrt(1 - _E2 * s * s), _EP2 * c * c, d * c
    m = _A * (_M * p - (3 * _E2 / 8 + 3 * _E2**2 / 32 + 45 * _E2**3 / 1024) * math.sin(2 * p)
              + (15 * _E2**2 / 256 + 45 * _E2**3 / 1024) * math.sin(4 * p) - 35 * _E2**3 / 3072 * math.sin(6 * p))
    e = _K * v * (a + (1 - t + q) * a**3 / 6 + (5 - 18 * t + t * t + 72 * q - 58 * _EP2) * a**5 / 120)
    n = _K * (m + v * math.tan(p) * (a * a / 2 + (5 - t + 9 * q + 4 * q * q) * a**4 / 24
                                     + (61 - 58 * t + t * t + 600 * q - 330 * _EP2) * a**6 / 720))
    return e + 500000, n - 6000000


def to_wgs(e, n):
    """(восток, север) -> (широта, долгота)"""
    mu = (n + 6000000) / _K / (_A * _M)
    p = (mu + (3 * _E1 / 2 - 27 * _E1**3 / 32) * math.sin(2 * mu) + (21 * _E1**2 / 16 - 55 * _E1**4 / 32) * math.sin(4 * mu)
         + 151 * _E1**3 / 96 * math.sin(6 * mu) + 1097 * _E1**4 / 512 * math.sin(8 * mu))
    s, c, tn = math.sin(p), math.cos(p), math.tan(p)
    q, t, w = _EP2 * c * c, tn * tn, 1 - _E2 * s * s
    v, r = _A / math.sqrt(w), _A * (1 - _E2) / w**1.5
    d = (e - 500000) / (v * _K)
    lat = p - v * tn / r * (d * d / 2 - (5 + 3 * t + 10 * q - 4 * q * q - 9 * _EP2) * d**4 / 24
                            + (61 + 90 * t + 298 * q + 45 * t * t - 252 * _EP2 - 3 * q * q) * d**6 / 720)
    lon = _LON0 + (d - (1 + 2 * t + q) * d**3 / 6
                   + (5 - 2 * q + 28 * t - 3 * q * q + 8 * _EP2 + 24 * t * t) * d**5 / 120) / c
    return math.degrees(lat), math.degrees(lon)


def read_dbf(b, encoding="utf-8"):
    count, head, size = struct.unpack("<IHH", b[4:12])
    fields, pos = [], 1
    for o in range(32, head - 1, 32):
        if b[o] == 13:
            break
        fields.append((b[o:o + 11].split(b"\0")[0].decode("ascii"), pos, pos + b[o + 16]))
        pos += b[o + 16]
    for i in range(count):
        r = b[head + i * size:head + (i + 1) * size]
        yield {n: r[a:z].decode(encoding, "replace").strip() for n, a, z in fields}


def read_shp(b):
    """Полигоны как списки колец [(восток, север), ...]; пустая геометрия - []."""
    o = 100
    while o < len(b):
        size = struct.unpack(">i", b[o + 4:o + 8])[0] * 2
        c = b[o + 8:o + 8 + size]
        o += 8 + size
        if struct.unpack("<i", c[:4])[0] not in (5, 15, 25):
            yield []
            continue
        parts, points = struct.unpack("<2i", c[36:44])
        start = [*struct.unpack(f"<{parts}i", c[44:44 + 4 * parts]), points]
        at = 44 + 4 * parts
        xy = struct.unpack(f"<{points * 2}d", c[at:at + 16 * points])
        yield [list(zip(xy[2 * a:2 * z:2], xy[2 * a + 1:2 * z:2])) for a, z in zip(start, start[1:])]


def inside(x, y, rings):
    hit = False
    for ring in rings:
        for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                hit = not hit
    return hit
