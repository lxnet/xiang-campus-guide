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
    if not isinstance(document, dict):
        raise ValueError("Missing glTF 2.0 JSON document")
    asset = document.get("asset")
    if not isinstance(asset, dict) or asset.get("version") != "2.0":
        raise ValueError("Missing glTF 2.0 asset")
    validate_gltf(document)
    return document


def require_array(container, key, label):
    values = container.get(key, [])
    if not isinstance(values, list):
        raise ValueError(f"glTF {label} must be an array")
    return values


def validate_gltf(document):
    """Validate the glTF structures used by the extractor."""
    scenes = require_array(document, "scenes", "scenes")
    nodes = require_array(document, "nodes", "nodes")
    meshes = require_array(document, "meshes", "meshes")
    accessors = require_array(document, "accessors", "accessors")
    buffer_views = require_array(document, "bufferViews", "bufferViews")
    buffers = require_array(document, "buffers", "buffers")
    for label, entries in (("scene", scenes), ("node", nodes), ("mesh", meshes),
                           ("accessor", accessors), ("bufferView", buffer_views),
                           ("buffer", buffers)):
        for index, entry in enumerate(entries):
            if not isinstance(entry, dict):
                raise ValueError(f"glTF {label} {index} must be an object")
    for index, buffer in enumerate(buffers):
        byte_length = buffer.get("byteLength")
        if type(byte_length) is not int or not 0 < byte_length <= 0x7FFFFFFF:
            raise ValueError(f"glTF buffer {index} byteLength must be a positive integer")
    for scene in scenes:
        for root in require_array(scene, "nodes", "scene nodes"):
            item(nodes, root, "scene root")
    for node in nodes:
        for child in require_array(node, "children", "node children"):
            item(nodes, child, "child node")
        if "matrix" in node:
            if any(key in node for key in ("translation", "rotation", "scale")):
                raise ValueError("Node matrix cannot be combined with TRS transforms")
            vector(node["matrix"], 16)
        else:
            vector(node.get("translation", [0, 0, 0]), 3)
            vector(node.get("rotation", [0, 0, 0, 1]), 4)
            vector(node.get("scale", [1, 1, 1]), 3)
    for mesh in meshes:
        primitives = require_array(mesh, "primitives", "mesh primitives")
        for primitive in primitives:
            if not isinstance(primitive, dict):
                raise ValueError("Mesh primitive must be an object")
            attributes = primitive.get("attributes")
            if not isinstance(attributes, dict):
                raise ValueError("Primitive attributes must be an object")
            position = attributes.get("POSITION")
            accessor = item(accessors, position, "POSITION accessor")
            validate_position_accessor(accessor, buffer_views, buffers)


def validate_position_accessor(accessor, buffer_views, buffers):
    if type(accessor.get("count")) is not int or accessor["count"] <= 0:
        raise ValueError("POSITION accessor count must be a positive integer")
    if (type(accessor.get("componentType")) is not int
            or accessor["componentType"] != 5126):
        raise ValueError("POSITION accessor componentType must be FLOAT (5126)")
    if accessor.get("type") != "VEC3" or "min" not in accessor or "max" not in accessor:
        raise ValueError("Every POSITION accessor needs VEC3 min/max bounds")
    view_index = accessor.get("bufferView")
    view = item(buffer_views, view_index, "POSITION bufferView")
    buffer = item(buffers, view.get("buffer"), "bufferView buffer")
    buffer_length = buffer.get("byteLength")
    if type(buffer_length) is not int or not 0 < buffer_length <= 0x7FFFFFFF:
        raise ValueError("bufferView buffer byteLength must be a positive integer")
    view_offset = view.get("byteOffset", 0)
    if type(view_offset) is not int or view_offset < 0:
        raise ValueError("bufferView byteOffset must be a nonnegative integer")
    element_size = 12
    byte_stride = view.get("byteStride", element_size)
    if (type(byte_stride) is not int or byte_stride < element_size
            or byte_stride % 4 != 0 or byte_stride > 252):
        raise ValueError("POSITION bufferView byteStride must be 12-252 and divisible by 4")
    if type(view.get("byteLength")) is not int or not 0 < view["byteLength"] <= 0x7FFFFFFF:
        raise ValueError("POSITION bufferView byteLength must be a positive integer")
    if view_offset + view["byteLength"] > buffer_length:
        raise ValueError("POSITION bufferView exceeds its buffer")
    accessor_offset = accessor.get("byteOffset", 0)
    if type(accessor_offset) is not int or accessor_offset < 0 or accessor_offset % 4 != 0:
        raise ValueError("POSITION accessor byteOffset must be a nonnegative multiple of 4")
    required = accessor_offset + (accessor["count"] - 1) * byte_stride + element_size
    if required > view["byteLength"]:
        raise ValueError("POSITION accessor exceeds its bufferView")
    vector(accessor["min"], 3)
    vector(accessor["max"], 3)


def vector(values, count):
    try:
        result = [float(value) for value in values]
    except (TypeError, ValueError, OverflowError) as exc:
        raise ValueError(f"Expected {count} finite numeric components") from exc
    if len(result) != count or not all(math.isfinite(value) for value in result):
        raise ValueError(f"Expected {count} finite numeric components")
    return result


def display_name(entry, default):
    name = entry.get("name")
    return name if isinstance(name, str) and name else default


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


def mesh_bounds(mesh, accessors, buffer_views, buffers, world):
    points = []
    for primitive in mesh.get("primitives", []):
        position = primitive.get("attributes", {}).get("POSITION")
        accessor = item(accessors, position, "POSITION accessor")
        validate_position_accessor(accessor, buffer_views, buffers)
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
    nodes = require_array(document, "nodes", "nodes")
    meshes = require_array(document, "meshes", "meshes")
    accessors = require_array(document, "accessors", "accessors")
    buffer_views = require_array(document, "bufferViews", "bufferViews")
    buffers = require_array(document, "buffers", "buffers")
    if not all(isinstance(entry, dict) for entry in itertools.chain(nodes, meshes, accessors, buffer_views, buffers)):
        raise ValueError("glTF nodes, meshes, accessors, bufferViews and buffers must be objects")
    parents = {}
    for parent, node in enumerate(nodes):
        for child in require_array(node, "children", "node children"):
            item(nodes, child, "child node")
            if child in parents:
                raise ValueError(f"Node {child} has multiple parent references")
            parents[child] = parent
    roots = []
    for scene in require_array(document, "scenes", "scenes"):
        if not isinstance(scene, dict):
            raise ValueError("glTF scene must be an object")
        for root in require_array(scene, "nodes", "scene nodes"):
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
            low, high = mesh_bounds(mesh, accessors, buffer_views, buffers, world)
            objects.append({
                "name": display_name(node, display_name(mesh, f"mesh_{mesh_index}_node_{index}")),
                "meshIndex": mesh_index,
                "nodeIndex": index,
                "min": low,
                "max": high,
                "center": [(a + b) / 2 for a, b in zip(low, high)],
                "size": [b - a for a, b in zip(low, high)],
            })
        stack.extend((child, world)
                     for child in reversed(require_array(node, "children", "node children")))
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
    except (OSError, ValueError, KeyError, TypeError, OverflowError) as exc:
        parser.exit(1, f"Extraction failed: {exc}\n")
    print(f"Indexed {len(index['objects'])} mesh nodes; axes=Y-up, unitsPerMeter=null")


if __name__ == "__main__":
    main()
