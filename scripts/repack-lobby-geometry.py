"""Share identical vertices and store eligible GLB indices as 16-bit values.

Usage: python scripts/repack-lobby-geometry.py INPUT_DIR OUTPUT_DIR
Only changed files are written. The source files are never modified.
"""

import json
import struct
import sys
from pathlib import Path

MAGIC = 0x46546C67
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
COMPONENT_SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
COMPONENT_COUNT = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4,
                   'MAT2': 4, 'MAT3': 9, 'MAT4': 16}


def parse_glb(data):
    magic, version, length = struct.unpack_from('<III', data)
    if (magic, version, length) != (MAGIC, 2, len(data)):
        raise ValueError('invalid GLB header')
    json_length, json_type = struct.unpack_from('<II', data, 12)
    if json_type != JSON_CHUNK:
        raise ValueError('missing JSON chunk')
    doc = json.loads(data[20:20 + json_length])
    bin_header = 20 + json_length
    bin_length, bin_type = struct.unpack_from('<II', data, bin_header)
    if bin_type != BIN_CHUNK or bin_header + 8 + bin_length != len(data):
        raise ValueError('invalid BIN chunk')
    return doc, data[bin_header + 8:]


def view_data(doc, binary, number):
    view = doc['bufferViews'][number]
    start = view.get('byteOffset', 0)
    return binary[start:start + view['byteLength']]


def index_values(doc, binary, number):
    accessor = doc['accessors'][number]
    width = {5123: 2, 5125: 4}[accessor['componentType']]
    view = doc['bufferViews'][accessor['bufferView']]
    stride = view.get('byteStride', width)
    start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    fmt = '<H' if width == 2 else '<I'
    return [struct.unpack_from(fmt, binary, start + i * stride)[0]
            for i in range(accessor['count'])]


def vertex_element(doc, binary, number, vertex, padded=False):
    accessor = doc['accessors'][number]
    view = doc['bufferViews'][accessor['bufferView']]
    size = COMPONENT_SIZE[accessor['componentType']] * COMPONENT_COUNT[accessor['type']]
    stride = view.get('byteStride', size)
    start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0) + vertex * stride
    return binary[start:start + (stride if padded else size)]


def primitive_attributes(primitive):
    return list(dict.fromkeys([
        *primitive['attributes'].values(),
        *(number for target in primitive.get('targets', []) for number in target.values()),
    ]))


def convert(data):
    doc, binary = parse_glb(data)
    if len(doc.get('buffers', [])) != 1 or doc['buffers'][0].get('uri'):
        raise ValueError('expected one embedded buffer')
    primitives = [(mi, pi, primitive)
                  for mi, mesh in enumerate(doc.get('meshes', []))
                  for pi, primitive in enumerate(mesh['primitives'])]
    index_accessors = {p['indices'] for _, _, p in primitives if 'indices' in p}
    users = {}
    for number, accessor in enumerate(doc['accessors']):
        if 'bufferView' in accessor:
            users.setdefault(accessor['bufferView'], []).append(number)
    image_views = {image['bufferView'] for image in doc.get('images', [])
                   if 'bufferView' in image}
    primitive_users = {}
    for _, _, primitive in primitives:
        for number in primitive_attributes(primitive) + ([primitive['indices']] if 'indices' in primitive else []):
            primitive_users[number] = primitive_users.get(number, 0) + 1
    other_users = {number for skin in doc.get('skins', [])
                   for number in [skin.get('inverseBindMatrices')] if number is not None}
    other_users.update(number for animation in doc.get('animations', [])
                       for sampler in animation['samplers']
                       for number in (sampler['input'], sampler['output']))
    replacements = {}
    proposals = []
    for mi, pi, primitive in primitives:
        if 'indices' not in primitive:
            continue
        index_number = primitive['indices']
        index_accessor = doc['accessors'][index_number]
        index_view_number = index_accessor['bufferView']
        index_view = doc['bufferViews'][index_view_number]
        width = COMPONENT_SIZE.get(index_accessor['componentType'])
        if (index_accessor['componentType'] not in (5123, 5125) or
                index_accessor['type'] != 'SCALAR' or index_accessor.get('sparse') or
                index_accessor.get('byteOffset', 0) or index_view.get('byteStride') or
                index_view.get('extensions') or index_view_number in image_views or
                users.get(index_view_number) != [index_number] or
                primitive_users[index_number] != 1 or
                index_view['byteLength'] != index_accessor['count'] * width):
            continue
        attributes = primitive_attributes(primitive)
        if not attributes:
            continue
        count = doc['accessors'][attributes[0]]['count']
        if any(doc['accessors'][number]['count'] != count or
               doc['accessors'][number].get('sparse') or
               doc['accessors'][number].get('byteOffset', 0) or
               number in other_users or primitive_users[number] != 1 or
               users.get(doc['accessors'][number]['bufferView']) != [number] or
               doc['accessors'][number]['bufferView'] in image_views or
               doc['bufferViews'][doc['accessors'][number]['bufferView']].get('extensions') or
               doc['bufferViews'][doc['accessors'][number]['bufferView']]['byteLength'] !=
               count * doc['bufferViews'][doc['accessors'][number]['bufferView']].get(
                   'byteStride', COMPONENT_SIZE[doc['accessors'][number]['componentType']] *
                   COMPONENT_COUNT[doc['accessors'][number]['type']])
               for number in attributes):
            continue
        values = index_values(doc, binary, index_number)
        if max(values, default=0) >= count:
            raise ValueError(f'mesh {mi} primitive {pi}: index out of range')
        unique = {}
        retained = []
        remap = []
        for vertex in range(count):
            key = tuple(vertex_element(doc, binary, number, vertex) for number in attributes)
            if key not in unique:
                unique[key] = len(retained)
                retained.append(vertex)
            remap.append(unique[key])
        if len(retained) == count:
            continue
        strides = [doc['bufferViews'][doc['accessors'][number]['bufferView']].get(
            'byteStride', COMPONENT_SIZE[doc['accessors'][number]['componentType']] *
            COMPONENT_COUNT[doc['accessors'][number]['type']]) for number in attributes]
        proposals.append((mi, pi, attributes, index_number, retained,
                          [remap[value] for value in values],
                          (count - len(retained)) * sum(strides)))
    # Keep tiny one-off binary changes out of the PR.
    if sum(item[-1] for item in proposals) < 32768:
        proposals = []
    deduplicated = []
    for mi, pi, attributes, index_number, retained, values, _ in proposals:
        for number in attributes:
            accessor = doc['accessors'][number]
            view_number = accessor['bufferView']
            replacements[view_number] = b''.join(
                vertex_element(doc, binary, number, vertex, padded=True)
                for vertex in retained)
            accessor['count'] = len(retained)
        index_accessor = doc['accessors'][index_number]
        width = 2 if max(values, default=0) <= 65535 else 4
        replacements[index_accessor['bufferView']] = struct.pack(
            f'<{len(values)}{"H" if width == 2 else "I"}', *values)
        index_accessor['componentType'] = 5123 if width == 2 else 5125
        deduplicated.append((mi, pi))

    converted = []
    for number in sorted(index_accessors):
        accessor = doc['accessors'][number]
        if accessor['componentType'] != 5125 or accessor['bufferView'] in replacements:
            continue
        view_number = accessor['bufferView']
        view = doc['bufferViews'][view_number]
        if (accessor['type'] != 'SCALAR' or accessor.get('sparse') or
                accessor.get('byteOffset', 0) != 0 or view.get('byteStride') or
                view.get('extensions') or view_number in image_views or
                users.get(view_number) != [number] or
                view['byteLength'] != accessor['count'] * 4):
            raise ValueError(f'unsupported 32-bit index layout: accessor {number}')
        values = index_values(doc, binary, number)
        if max(values, default=0) > 65535:
            continue
        replacements[view_number] = struct.pack(f'<{len(values)}H', *values)
        accessor['componentType'] = 5123
        converted.append(number)
    if not replacements:
        return None, {'indices': 0, 'primitives': 0}

    # Every untouched bufferView remains byte-for-byte identical.
    output_binary = bytearray()
    for number, view in enumerate(doc['bufferViews']):
        output_binary.extend(b'\0' * (-len(output_binary) % 4))
        payload = replacements.get(number)
        if payload is None:
            payload = view_data(doc, binary, number)
        view['byteOffset'] = len(output_binary)
        view['byteLength'] = len(payload)
        output_binary.extend(payload)
    output_binary.extend(b'\0' * (-len(output_binary) % 4))
    doc['buffers'][0]['byteLength'] = len(output_binary)
    json_bytes = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode('utf8')
    json_bytes += b' ' * (-len(json_bytes) % 4)
    result = (struct.pack('<III', MAGIC, 2, 12 + 8 + len(json_bytes) + 8 + len(output_binary)) +
              struct.pack('<II', len(json_bytes), JSON_CHUNK) + json_bytes +
              struct.pack('<II', len(output_binary), BIN_CHUNK) + output_binary)
    verify(data, result, set(replacements), set(deduplicated))
    return result, {'indices': len(converted), 'primitives': len(deduplicated)}


def verify(before, after, changed_views, deduplicated):
    old_doc, old_bin = parse_glb(before)
    new_doc, new_bin = parse_glb(after)
    for number in range(len(old_doc['bufferViews'])):
        if number in changed_views:
            continue
        if view_data(old_doc, old_bin, number) != view_data(new_doc, new_bin, number):
            raise ValueError(f'bufferView {number} changed unexpectedly')
    for mi, mesh in enumerate(old_doc.get('meshes', [])):
        for pi, primitive in enumerate(mesh['primitives']):
            if 'indices' not in primitive:
                continue
            number = primitive['indices']
            old_values = index_values(old_doc, old_bin, number)
            new_values = index_values(new_doc, new_bin, number)
            if (mi, pi) not in deduplicated:
                if old_values != new_values:
                    raise ValueError(f'mesh {mi} primitive {pi}: index values changed')
                continue
            if len(old_values) != len(new_values):
                raise ValueError(f'mesh {mi} primitive {pi}: triangle count changed')
            for attribute in primitive_attributes(primitive):
                for old_vertex, new_vertex in zip(old_values, new_values):
                    if (vertex_element(old_doc, old_bin, attribute, old_vertex) !=
                            vertex_element(new_doc, new_bin, attribute, new_vertex)):
                        raise ValueError(f'mesh {mi} primitive {pi}: vertex data changed')
    # Node, skin, animation, image and material JSON must be identical.
    for key in ('nodes', 'skins', 'animations', 'images', 'textures', 'materials',
                'meshes', 'scenes', 'scene', 'extensionsUsed', 'extensionsRequired'):
        if old_doc.get(key) != new_doc.get(key):
            raise ValueError(f'{key} changed unexpectedly')


def main(source, target):
    source = source.resolve()
    target = target.resolve()
    if not source.is_dir():
        raise ValueError(f'input directory does not exist: {source}')
    if source == target:
        raise ValueError('input and output directories must be different')
    target.mkdir(parents=True, exist_ok=True)
    total_before = total_after = 0
    changed = 0
    for path in sorted(source.glob('*.glb')):
        original = path.read_bytes()
        output, stats = convert(original)
        if output is None:
            continue
        (target / path.name).write_bytes(output)
        total_before += len(original)
        total_after += len(output)
        changed += 1
        print(f'{path.name}: {len(original)} -> {len(output)} bytes, '
              f'{stats["indices"]} index accessors, '
              f'{stats["primitives"]} shared-vertex primitives')
    print(f'{changed} files: {total_before} -> {total_after} bytes '
          f'({total_before - total_after} saved)')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]), Path(sys.argv[2]))
