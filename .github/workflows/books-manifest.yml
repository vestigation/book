#!/usr/bin/env python3
"""Scan ./books and write books/books.json so the app can list your PDFs instantly.

Run it after adding or removing books:   python3 make-manifest.py
(The GitHub Action in .github/workflows/books-manifest.yml does this on every push.)

Optional: books/titles.json lets you fix a title, or add an author/category,
for any file. It is never overwritten by this script:

    {
      "Good_to_Great_Why_Some_Companies_Make_th.pdf": "Good to Great",
      "OUTLANDER.pdf": {"title": "Outlander", "author": "Diana Gabaldon", "category": "Romance"}
    }
"""
import json, pathlib, re

here = pathlib.Path(__file__).resolve().parent
root = here / "books"
root.mkdir(exist_ok=True)

overrides = {}
ov_file = root / "titles.json"
if ov_file.exists():
    try:
        overrides = json.loads(ov_file.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise SystemExit(f"books/titles.json is not valid JSON: {e}")

EXTS = {".pdf", ".epub", ".doc", ".docx", ".txt", ".md", ".fb2", ".odt", ".rtf"}
files = [f for f in root.iterdir() if f.is_file() and f.suffix.lower() in EXTS]
items = []
for f in sorted(files, key=lambda p: p.name.lower()):
    title = re.sub(r"\s+", " ", f.stem.replace("_", " ")).strip()
    item = {"file": f.name, "title": title, "size": f.stat().st_size}
    extra = overrides.get(f.name)
    if isinstance(extra, str):
        item["title"] = extra
    elif isinstance(extra, dict):
        item.update({k: v for k, v in extra.items() if k in ("title", "author", "category") and v})
    items.append(item)

(root / "books.json").write_text(
    json.dumps(items, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
)
print(f"books/books.json: {len(items)} books")
