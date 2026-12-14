"""Compile Triga's scene into one offline WebGPU document."""
import base64
import json
import math
import os
from pathlib import Path
import struct
import subprocess
import sys

HERE = Path(__file__).resolve().parent


def pack(rows):
    meshes = []
    views = []
    for line in rows:
        tag, *fields = line.split()
        if tag == 'mesh':
            key, vertices, count = map(int, fields)
            points = list(map(float, next(rows).split()))
            indices = list(map(int, next(rows).split()))
            assert key == len(meshes) and len(points) == vertices * 3
            assert all(map(math.isfinite, points)) and len(indices) == count and count % 3 == 0
            assert min(indices) >= 0 and max(indices) < vertices
            meshes.append(dict(points=points, indices=indices, instances=bytearray()))
        elif tag == 'i':
            item = list(map(float, fields[1:]))
            assert len(item) == 11 and all(map(math.isfinite, item)) and min(item[4:7]) > 0
            assert 0 <= int(fields[0]) < len(meshes) and 0 <= item[3] <= 0xffffff
            meshes[int(fields[0])]['instances'].extend(struct.pack('<11f4x', *item))
        elif tag == 'v':
            view = list(map(float, fields))
            assert len(view) == 7 and all(map(math.isfinite, view))
            assert view[1] > 0 and view[-1] > 0 and abs(math.hypot(*view[3:6]) - 1) < 1e-4
            views.append(view)
        else:
            raise ValueError(line)
    assert len(views) == 80 * 30 and len(meshes) == 3
    triangles = objects = 0
    for mesh in meshes:
        payload = mesh['instances']
        mesh['count'] = len(payload) // 48
        triangles += mesh['count'] * (len(mesh['indices']) // 3)
        objects += mesh['count']
        mesh['instances'] = base64.b64encode(payload).decode('ascii')
    assert triangles >= 1_000_000 and objects >= 10_000
    print(f'{objects:,} instances, {triangles:,} triangles, {len(views)} camera samples')
    return dict(meshes=meshes, views=views, triangles=triangles, objects=objects)


def build(out):
    faber = os.environ.get('FABER_BIN', 'faber')
    result = subprocess.run([faber, 'run', '--library-home', str(HERE.parents[2]), 'ciudad.fab'],
                            cwd=HERE, stdout=subprocess.PIPE, text=True, check=True)
    scene = pack(iter(result.stdout.splitlines()))
    html = (HERE / 'index.html').read_text()
    html = html.replace('/*CITY_DATA*/', json.dumps(scene, separators=(',', ':')))
    html = html.replace('/*SHADER*/', json.dumps((HERE / 'city.wgsl').read_text()))
    html = html.replace('/*PLAYER*/', (HERE / 'player.js').read_text())
    out.parent.mkdir(exist_ok=True, parents=True)
    out.write_text(html)
    print(out)


if __name__ == '__main__':
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'dist' / 'Buenos-Aires.html')
