import json

data = json.load(open("d:/Alok/GEN AI/PROJECTS/RAGShield/ai-service/evaluation_datasets/ragshield_core_v1.json"))
cases = data["test_cases"]
print(f"Total cases: {len(cases)}")

missing_keys = []
for case in cases:
    inp = case.get("input", {})
    mocks = inp.get("mock_retrieved_docs", [])
    for mock in mocks:
        for key in ["document_title", "page_number", "document_version", "chunk_id"]:
            if key not in mock:
                missing_keys.append((case["test_id"], key))

print(f"Missing keys count: {len(missing_keys)}")
for test_id, key in missing_keys:
    print(f"  {test_id}: missing '{key}'")

# Check document_text cases too
for case in cases:
    inp = case.get("input", {})
    if "document_text" in inp:
        if "integrity_verified" not in inp:
            print(f"  {case['test_id']} (document_text): missing 'integrity_verified'")
