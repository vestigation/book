#!/usr/bin/env python3
"""Scan ./books and write books/books.json so the app can list your PDFs instantly.

Run it after adding or removing books:   python3 make-manifest.py
(The included GitHub Action does this for you on every push.)

Titles you edit by hand in books.json (and author/category fields) are kept when you regenerate.
"""
import json, pathlib, re

root = pathlib.Path(__file__).parent / "books"
out = root / "books.json"
old = {}
try:
    for x in json.loads(out.read_text(encoding="utf-8")):
        old[x.get("file")] = x
except Exception:
    pass

items = []
parsed_dir = root / "parsed"
for f in sorted(root.glob("*.pdf"), key=lambda p: p.name.lower()):
    auto = re.sub(r"\s+", " ", f.stem.replace("_", " ")).strip()
    prev = old.get(f.name, {})
    item = {"file": f.name, "title": auto, "size": f.stat().st_size}
    pj = parsed_dir / f"{f.name}.json"
    if pj.is_file():
        item["parsed"] = f"books/parsed/{f.name}.json"
        item["parsedSize"] = pj.stat().st_size
    # keep a title that was edited by hand (differs from the auto-generated one), plus author/category
    if prev.get("title") and prev["title"] != auto:
        item["title"] = prev["title"]
    for k in ("author", "category"):
        if prev.get(k):
            item[k] = prev[k]
    items.append(item)

out.write_text(json.dumps(items, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"books/books.json: {len(items)} books")
