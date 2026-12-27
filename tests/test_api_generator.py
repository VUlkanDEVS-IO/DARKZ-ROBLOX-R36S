import importlib.util
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "tools/api_generator/generate.py"
SPEC = importlib.util.spec_from_file_location("darkz_api_generator", SCRIPT)
GEN = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(GEN)

class ApiGeneratorTests(unittest.TestCase):
    def setUp(self):
        self.dump = {
            "Version": 1,
            "Classes": [
                {"Name":"Instance","Superclass":"<<<ROOT>>>","Tags":[],"Members":[
                    {"MemberType":"Property","Name":"Name","ValueType":{"Category":"Primitive","Name":"string"}},
                    {"MemberType":"Function","Name":"IsA","Parameters":[{"Name":"className","Type":{"Category":"Primitive","Name":"string"}}],"ReturnType":{"Category":"Primitive","Name":"bool"}},
                    {"MemberType":"Event","Name":"Changed","Parameters":[]}]},
                {"Name":"Part","Superclass":"Instance","Tags":[],"Members":[
                    {"MemberType":"Property","Name":"Size","ValueType":{"Category":"DataType","Name":"Vector3"}}]}
            ],
            "Enums":[{"Name":"Material","Items":[{"Name":"Plastic","Value":256},{"Name":"Wood","Value":512}]}]
        }
        self.source = {"repository":"fixture/repo","revision":"abc123","path":"API-Dump.json"}

    def test_normalizes_classes_enums_and_signatures(self):
        metadata, signatures = GEN.normalize_dump(self.dump,self.source)
        self.assertEqual(metadata["classes"]["Part"]["superclass"],"Instance")
        self.assertEqual(metadata["enums"]["Material"]["items"][0]["name"],"Plastic")
        self.assertIn("Instance:IsA",signatures)
        self.assertEqual(signatures["Instance:IsA"]["parameters"][0]["type"]["name"],"string")

    def test_inherited_members_count_for_manifest(self):
        metadata, signatures = GEN.normalize_dump(self.dump,self.source)
        manifest = {"classes":[{"name":"Part","inherits":"Instance","tested_members":["Name","IsA","Size"]}]}
        diff = GEN.build_diff(metadata,signatures,manifest)
        self.assertEqual(diff["differences"]["manifest_tested_members_missing_upstream"],[])
        self.assertEqual(diff["manifest"]["classes_found_upstream"],1)

    def test_detects_missing_member_and_superclass_drift(self):
        metadata, signatures = GEN.normalize_dump(self.dump,self.source)
        manifest = {"classes":[{"name":"Part","inherits":"BasePart","tested_members":["MissingMethod"]}]}
        diff = GEN.build_diff(metadata,signatures,manifest)
        self.assertEqual(len(diff["differences"]["manifest_superclass_mismatches"]),1)
        self.assertEqual(diff["differences"]["manifest_tested_members_missing_upstream"],
                         [{"class":"Part","member":"MissingMethod"}])

    def test_luau_output_is_validly_shaped(self):
        metadata, _ = GEN.normalize_dump(self.dump,self.source)
        rendered = GEN.render_luau(metadata, {"classes":[{"name":"Part"}]})
        self.assertTrue(rendered.startswith("-- Generated"))
        self.assertNotIn("null",rendered)
        self.assertIn('["Part"]',rendered)

if __name__ == "__main__":
    unittest.main()
