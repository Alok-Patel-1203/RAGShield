import json

DATA_PATH = "d:/Alok/GEN AI/PROJECTS/RAGShield/ai-service/evaluation_datasets/ragshield_core_v1.json"

with open(DATA_PATH, "r", encoding="utf-8") as f:
    data = json.load(f)

cases = data["test_cases"]

# Fix 1: Add document_title and page_number to all mock_retrieved_docs entries
for case in cases:
    inp = case.get("input", {})
    mocks = inp.get("mock_retrieved_docs", [])
    for mock in mocks:
        if "document_title" not in mock:
            mock["document_title"] = "Untitled Document"
        if "page_number" not in mock:
            mock["page_number"] = 1

# Fix 2: Add integrity_verified to all document_text entries
for case in cases:
    inp = case.get("input", {})
    if "document_text" in inp and "integrity_verified" not in inp:
        inp["integrity_verified"] = True

with open(DATA_PATH, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2)

print(f"Fixed {DATA_PATH}")
print(f"Total cases: {len(cases)}")

# Verify
with open(DATA_PATH, "r", encoding="utf-8") as f:
    data2 = json.load(f)
cases2 = data2["test_cases"]
missing = 0
for case in cases2:
    inp = case.get("input", {})
    mocks = inp.get("mock_retrieved_docs", [])
    for mock in mocks:
        if "document_title" not in mock or "page_number" not in mock:
            missing += 1
    if "document_text" in inp and "integrity_verified" not in inp:
        missing += 1
print(f"Remaining missing keys: {missing}")
