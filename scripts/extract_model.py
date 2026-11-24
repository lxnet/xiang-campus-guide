#!/usr/bin/env python3
"""World-space bounds are conservative model extents, not surveyed entrances."""

import argparse
import itertools
import json
import math
from pathlib import Path
import struct


IDENTITY = [[1.0 if row == col else 0.0 for col in range(4)] for row in range(4)]


def read_glb_json(path):
    """Validate the GLB 2 container and decode only its JSON chunk."""
    with Path(path).open("rb") as stream:
        header = stream.read(12)
        if len(header) != 12:
            raise ValueError("Truncated GLB header")
        magic, version, length = struct.unpack("<4sII", header)
        if magic != b"glTF" or version != 2:
            raise ValueError("Expected a GLB version 2 file")
        if length != Path(path).stat().st_size:
            raise ValueError("GLB declared length does not match file size")
        document = None
        while stream.tell() < length:
            chunk_header = stream.read(8)
            if len(chunk_header) != 8:
                raise ValueError("Truncated GLB chunk header")
            size, kind = struct.unpack("<II", chunk_header)
            if size % 4 or stream.tell() + size > length:
                raise ValueError("Invalid GLB chunk length")
            if kind == 0x4E4F534A:  # JSON
                if document is not None or stream.tell() != 20:
                    raise ValueError("GLB must have exactly one JSON chunk, first")
                document = json.loads(stream.read(size).decode("utf-8"))
            else:
                if document is None:
                    raise ValueError("GLB first chunk must be JSON")
                stream.seek(size, 1)
    if not isinstance(document, dict) or document.get("asset", {}).get("version") != "2.0":
        raise ValueError("Missing glTF 2.0 JSON document")
    return document


def vector(values, count):
    result = [float(value) for value in values]
    if len(result) != count or not all(math.isfinite(value) for value in result):
        raise ValueError(f"Expected {count} finite numeric components")
    return result


def item(items, index, label):
    if type(index) is not int or not 0 <= index < len(items):
        raise ValueError(f"Invalid {label} index: {index!r}")
    return items[index]


def multiply(left, right):
    return [[sum(left[r][k] * right[k][c] for k in range(4))
             for c in range(4)] for r in range(4)]


def local_matrix(node):
    """Use row-major math internally; glTF stores matrices column-major."""
    if "matrix" in node:
        values = vector(node["matrix"], 16)
        matrix = [[values[c * 4 + r] for c in range(4)] for r in range(4)]
        if matrix[3] != [0.0, 0.0, 0.0, 1.0]:
            raise ValueError("Node matrix must be affine")
        return matrix
    tx, ty, tz = vector(node.get("translation", [0, 0, 0]), 3)
    sx, sy, sz = vector(node.get("scale", [1, 1, 1]), 3)
    x, y, z, w = vector(node.get("rotation", [0, 0, 0, 1]), 4)
    norm = math.hypot(x, y, z, w)
    if norm == 0:
        raise ValueError("Rotation quaternion cannot be zero")
    # Normalize exporter roundoff. glTF quaternion order is [x, y, z, w].
    x, y, z, w = (component / norm for component in (x, y, z, w))
    # T * R * S: scale the rotation columns, not its rows.
    return [
        [(1 - 2 * (y*y + z*z)) * sx, 2 * (x*y - z*w) * sy, 2 * (x*z + y*w) * sz, tx],
        [2 * (x*y + z*w) * sx, (1 - 2 * (x*x + z*z)) * sy, 2 * (y*z - x*w) * sz, ty],
        [2 * (x*z - y*w) * sx, 2 * (y*z + x*w) * sy, (1 - 2 * (x*x + y*y)) * sz, tz],
        [0.0, 0.0, 0.0, 1.0],
    ]


def mesh_bounds(mesh, accessors, world):
    points = []
    for primitive in mesh.get("primitives", []):
        position = primitive.get("attributes", {}).get("POSITION")
        accessor = item(accessors, position, "POSITION accessor")
        if accessor.get("type") != "VEC3" or "min" not in accessor or "max" not in accessor:
            raise ValueError("Every POSITION accessor needs VEC3 min/max bounds")
        low, high = vector(accessor["min"], 3), vector(accessor["max"], 3)
        if any(a > b for a, b in zip(low, high)):
            raise ValueError("POSITION accessor min exceeds max")
        for corner in itertools.product(*zip(low, high)):
            points.append([sum(world[r][c] * corner[c] for c in range(3)) + world[r][3]
                           for r in range(3)])
    if not points:
        raise ValueError("Mesh has no bounded primitives")
    return ([min(p[axis] for p in points) for axis in range(3)],
            [max(p[axis] for p in points) for axis in range(3)])


def build_index(document):
    nodes = document.get("nodes", [])
    meshes = document.get("meshes", [])
    accessors = document.get("accessors", [])
    parents = {}
    for parent, node in enumerate(nodes):
        for child in node.get("children", []):
            item(nodes, child, "child node")
            if child in parents:
                raise ValueError(f"Node {child} has multiple parent references")
            parents[child] = parent
    roots = []
    for scene in document.get("scenes", []):
        for root in scene.get("nodes", []):
            item(nodes, root, "scene root")
            if root in parents:
                raise ValueError(f"Scene root {root} also has a parent")
            roots.append(root)
    # Include non-default scenes and unreferenced trees, not only scene 0.
    roots.extend(i for i in range(len(nodes)) if i not in parents)
    stack = [(root, IDENTITY) for root in reversed(list(dict.fromkeys(roots)))]
    visited, objects = set(), []
    while stack:
        index, parent_world = stack.pop()
        if index in visited:
            raise ValueError(f"Repeated node or hierarchy cycle at {index}")
        visited.add(index)
        node = nodes[index]
        world = multiply(parent_world, local_matrix(node))
        if "mesh" in node:
            mesh_index = node["mesh"]
            mesh = item(meshes, mesh_index, "mesh")
            low, high = mesh_bounds(mesh, accessors, world)
            objects.append({
                "name": node.get("name") or mesh.get("name") or f"mesh_{mesh_index}_node_{index}",
                "meshIndex": mesh_index,
                "nodeIndex": index,
                "min": low,
                "max": high,
                "center": [(a + b) / 2 for a, b in zip(low, high)],
                "size": [b - a for a, b in zip(low, high)],
            })
        stack.extend((child, world) for child in reversed(node.get("children", [])))
    if len(visited) != len(nodes):
        raise ValueError("Node hierarchy contains a cycle with no root")
    if not objects:
        raise ValueError("GLB contains no mesh nodes")
    objects.sort(key=lambda obj: obj["nodeIndex"])
    return {
        "modelVersion": "original",
        "axes": "Y-up",
        "unitsPerMeter": None,
        "bounds": {
            "min": [min(obj["min"][axis] for obj in objects) for axis in range(3)],
            "max": [max(obj["max"][axis] for obj in objects) for axis in range(3)],
        },
        "objects": objects,
    }


def main():
    root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", nargs="?", type=Path, default=root / "assets" / "campus.glb")
    parser.add_argument("output", nargs="?", type=Path, default=root / "data" / "model-index.json")
    args = parser.parse_args()
    try:
        if args.output.resolve() == args.input.resolve() or args.output.suffix.lower() != ".json":
            raise ValueError("Output must be a separate .json file; the input is read-only")
        index = build_index(read_glb_json(args.input))
        payload = json.dumps(index, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
        args.output.write_text(payload, encoding="utf-8")
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(1, f"Extraction failed: {exc}\n")
    print(f"Indexed {len(index['objects'])} mesh nodes; axes=Y-up, unitsPerMeter=null")


if __name__ == "__main__":
    main()
