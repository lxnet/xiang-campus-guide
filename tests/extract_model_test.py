import contextlib
import io
import json
import struct
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock


ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from scripts import extract_model


def make_glb(document):
    """Build a JSON-only GLB; bounds extraction does not need vertex bytes."""
    json_chunk = json.dumps(document, ensure_ascii=False).encode("utf-8")
    json_chunk += b" " * (-len(json_chunk) % 4)
    length = 20 + len(json_chunk)
    return (struct.pack("<4sII", b"glTF", 2, length)
            + struct.pack("<II", len(json_chunk), 0x4E4F534A) + json_chunk)


def minimal_document():
    return {
        "asset": {"version": "2.0"},
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "building"}],
        "meshes": [{
            "name": "mesh_name",
            "primitives": [{"attributes": {"POSITION": 0}}],
        }],
        "accessors": [{
            "count": 1,
            "componentType": 5126,
            "type": "VEC3",
            "bufferView": 0,
            "min": [0, 0, 0],
            "max": [1, 2, 3],
        }],
        "bufferViews": [{"buffer": 0, "byteLength": 12}],
        "buffers": [{"byteLength": 12}],
    }


class ExtractModelTests(unittest.TestCase):
    def read_document(self, document):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "input.glb"
            path.write_bytes(make_glb(document))
            return extract_model.read_glb_json(path)

    def assert_rejected(self, document, message):
        with self.assertRaisesRegex(ValueError, message):
            self.read_document(document)

    def test_asset_null_is_rejected(self):
        document = minimal_document()
        document["asset"] = None
        self.assert_rejected(document, "asset")

    def test_collection_container_and_entries_are_validated(self):
        for key in ("scenes", "nodes", "meshes", "accessors", "bufferViews", "buffers"):
            for invalid in (None, {}, 1, "array"):
                with self.subTest(key=key, invalid=invalid):
                    document = minimal_document()
                    document[key] = invalid
                    self.assert_rejected(document, key)

        entries = (("scenes", 0), ("nodes", 0), ("meshes", 0),
                   ("accessors", 0), ("bufferViews", 0), ("buffers", 0))
        for key, index in entries:
            for invalid in (None, [], 1, "object"):
                with self.subTest(key=key, invalid=invalid):
                    document = minimal_document()
                    document[key][index] = invalid
                    self.assert_rejected(document, "object")

    def test_missing_or_invalid_position_accessor_fields_are_rejected(self):
        for key in ("count", "componentType", "bufferView", "type", "min", "max"):
            message = "VEC3" if key == "type" else key
            with self.subTest(key=key):
                document = minimal_document()
                del document["accessors"][0][key]
                self.assert_rejected(document, message)

        invalid_fields = (
            ("count", None, "count"),
            ("count", True, "count"),
            ("count", 0, "count"),
            ("count", -1, "count"),
            ("count", 1.0, "count"),
            ("count", "1", "count"),
            ("componentType", None, "componentType"),
            ("componentType", True, "componentType"),
            ("componentType", 5123, "componentType"),
            ("componentType", 5126.0, "componentType"),
            ("bufferView", None, "bufferView"),
            ("bufferView", True, "bufferView"),
            ("bufferView", -1, "bufferView"),
            ("bufferView", 1, "bufferView"),
            ("type", None, "VEC3"),
            ("type", "VEC2", "VEC3"),
            ("min", None, "numeric"),
            ("min", [0, 0], "numeric"),
            ("max", [0, 0, 0, 0], "numeric"),
            ("max", [0, 0, "bad"], "numeric"),
        )
        for key, value, message in invalid_fields:
            with self.subTest(key=key, value=value):
                document = minimal_document()
                document["accessors"][0][key] = value
                self.assert_rejected(document, message)

    def test_position_buffer_layout_must_fit(self):
        invalid_layouts = (
            ({"bufferView": None}, "bufferView"),
            ({"byteOffset": -1}, "byteOffset"),
            ({"byteOffset": True}, "byteOffset"),
            ({"byteOffset": 1.0}, "byteOffset"),
            ({"byteOffset": 1}, "byteOffset"),
            ({"count": 2}, "exceeds"),
            ({"count": 2, "bufferView": 1}, "bufferView"),
        )
        for changes, message in invalid_layouts:
            with self.subTest(changes=changes):
                document = minimal_document()
                document["accessors"][0].update(changes)
                if changes.get("bufferView") == 1:
                    document["bufferViews"].append({
                        "buffer": 0, "byteLength": 12, "byteStride": 20,
                    })
                self.assert_rejected(document, message)

        for stride in (None, 0, 4, 11, 13, 256, -12, True, 12.0, "12"):
            with self.subTest(stride=stride):
                document = minimal_document()
                document["bufferViews"][0]["byteStride"] = stride
                self.assert_rejected(document, "byteStride")

        for byte_length in (None, 0, -1, True, 12.0, "12", 11, 0x80000000):
            with self.subTest(byteLength=byte_length):
                document = minimal_document()
                document["bufferViews"][0]["byteLength"] = byte_length
                self.assert_rejected(document, "byteLength|exceeds")

    def test_buffer_indices_offsets_and_ranges_are_validated(self):
        for value in (None, True, -1, 1, 99, 10 ** 400):
            with self.subTest(buffer=value):
                document = minimal_document()
                document["bufferViews"][0]["buffer"] = value
                self.assert_rejected(document, "bufferView buffer")

        for value in (None, True, -1, 1.0, "0", 10 ** 400):
            with self.subTest(byteOffset=value):
                document = minimal_document()
                document["bufferViews"][0]["byteOffset"] = value
                self.assert_rejected(document, "byteOffset|exceeds")

        for value in (None, True, 0, -1, 12.0, "12", 11, 10 ** 400):
            with self.subTest(bufferByteLength=value):
                document = minimal_document()
                document["buffers"][0]["byteLength"] = value
                self.assert_rejected(document, "byteLength|exceeds")

        document = minimal_document()
        document["bufferViews"][0].update({"buffer": 99, "byteOffset": -999})
        with self.assertRaisesRegex(ValueError, "bufferView buffer"):
            extract_model.build_index(document)

    def test_aligned_position_layouts_are_accepted(self):
        layouts = (
            (1, 0, None, 12),
            (1, 0, 12, 12),
            (2, 4, 16, 32),
            (2, 0, 16, 28),
        )
        for count, offset, stride, byte_length in layouts:
            with self.subTest(count=count, offset=offset, stride=stride):
                document = minimal_document()
                document["accessors"][0].update({"count": count, "byteOffset": offset})
                document["bufferViews"][0]["byteLength"] = byte_length
                document["buffers"][0]["byteLength"] = byte_length
                if stride is not None:
                    document["bufferViews"][0]["byteStride"] = stride
                self.assertEqual(
                    self.read_document(document)["accessors"][0]["count"], count)

        document = minimal_document()
        document["bufferViews"][0]["byteOffset"] = 8
        document["buffers"][0]["byteLength"] = 20
        self.assertEqual(self.read_document(document)["bufferViews"][0]["byteOffset"], 8)

    def test_matrix_and_trs_are_mutually_exclusive(self):
        for key in ("translation", "rotation", "scale"):
            with self.subTest(key=key):
                document = minimal_document()
                document["nodes"][0]["matrix"] = extract_model.IDENTITY
                document["nodes"][0][key] = {
                    "translation": [0, 0, 0],
                    "rotation": [0, 0, 0, 1],
                    "scale": [1, 1, 1],
                }[key]
                self.assert_rejected(document, "matrix.*TRS")

    def test_non_string_names_use_safe_fallbacks(self):
        cases = (
            (123, "mesh_name", "mesh_name"),
            (None, 456, "mesh_0_node_0"),
            (False, "", "mesh_0_node_0"),
            ([], {}, "mesh_0_node_0"),
            ("", None, "mesh_0_node_0"),
            ("   ", "mesh_name", "   "),
            ("valid", "mesh_name", "valid"),
        )
        for node_name, mesh_name, expected in cases:
            with self.subTest(nodeName=node_name, meshName=mesh_name):
                document = minimal_document()
                document["nodes"][0]["name"] = node_name
                document["meshes"][0]["name"] = mesh_name
                index = extract_model.build_index(self.read_document(document))
                self.assertEqual(index["objects"][0]["name"], expected)

    def test_null_primitive_is_rejected(self):
        document = minimal_document()
        document["meshes"][0]["primitives"] = [None]
        self.assert_rejected(document, "primitive")

    def test_oversized_integer_is_normalized_to_value_error(self):
        for key in ("count", "componentType", "bufferView"):
            with self.subTest(key=key):
                document = minimal_document()
                document["accessors"][0][key] = 10 ** 400
                self.assert_rejected(document, "count|componentType|bufferView|exceeds")

        document = minimal_document()
        document["nodes"][0]["matrix"] = extract_model.IDENTITY
        document["nodes"][0]["translation"] = [10 ** 400, 0, 0]
        self.assert_rejected(document, "matrix.*TRS")

        for key in ("byteStride", "byteLength"):
            with self.subTest(bufferViewKey=key):
                document = minimal_document()
                document["bufferViews"][0][key] = 10 ** 400
                self.assert_rejected(document, key)

        document = minimal_document()
        document["accessors"][0]["min"] = [10 ** 400, 0, 0]
        self.assert_rejected(document, "numeric")

        document = minimal_document()
        document["nodes"][0]["name"] = 10 ** 400
        self.assertEqual(
            extract_model.build_index(self.read_document(document))["objects"][0]["name"],
            "mesh_name")

    def test_normal_small_glb_produces_bounds(self):
        index = extract_model.build_index(self.read_document(minimal_document()))
        self.assertEqual(len(index["objects"]), 1)
        self.assertEqual(index["objects"][0]["name"], "building")
        self.assertEqual(index["objects"][0]["min"], [0.0, 0.0, 0.0])
        self.assertEqual(index["objects"][0]["max"], [1.0, 2.0, 3.0])
        self.assertEqual(index["objects"][0]["center"], [0.5, 1.0, 1.5])
        self.assertEqual(index["bounds"], {"min": [0.0, 0.0, 0.0], "max": [1.0, 2.0, 3.0]})

    def test_existing_model_index_is_unchanged(self):
        path = ROOT / "assets" / "campus.glb"
        expected = json.loads((ROOT / "data" / "model-index.json").read_text(encoding="utf-8"))
        actual = extract_model.build_index(extract_model.read_glb_json(path))
        self.assertEqual(actual, expected)
        self.assertEqual(len(actual["objects"]), 238)
        self.assertEqual([obj["nodeIndex"] for obj in actual["objects"]], list(range(238)))

    def test_main_reports_input_errors_without_traceback(self):
        document = minimal_document()
        document["asset"] = None
        with tempfile.TemporaryDirectory() as directory:
            input_path = Path(directory) / "bad.glb"
            output_path = Path(directory) / "index.json"
            input_path.write_bytes(make_glb(document))
            argv = ["extract_model.py", str(input_path), str(output_path)]
            stderr = io.StringIO()
            with mock.patch.object(sys, "argv", argv), contextlib.redirect_stderr(stderr):
                with self.assertRaises(SystemExit) as caught:
                    extract_model.main()
            self.assertEqual(caught.exception.code, 1)
            self.assertIn("Extraction failed:", stderr.getvalue())
            self.assertNotIn("Traceback", stderr.getvalue())
            self.assertFalse(output_path.exists())

            document = minimal_document()
            document["accessors"][0]["min"] = [10 ** 400, 0, 0]
            input_path.write_bytes(make_glb(document))
            stderr = io.StringIO()
            with mock.patch.object(sys, "argv", argv), contextlib.redirect_stderr(stderr):
                with self.assertRaises(SystemExit) as caught:
                    extract_model.main()
            self.assertEqual(caught.exception.code, 1)
            self.assertIn("Extraction failed:", stderr.getvalue())
            self.assertNotIn("Traceback", stderr.getvalue())
            self.assertFalse(output_path.exists())


if __name__ == "__main__":
    unittest.main()
