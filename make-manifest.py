#!/usr/bin/env python3
"""Scan ./books and write books/books.json so the app can list your PDFs instantly.

Run it after adding or removing books:   python3 make-manifest.py
(The included GitHub Action does this for you on every push.)
"""
import json, pathlib, re

root = pathlib.Path(__file__).parent / "books"
items = []
for f in sorted(root.glob("*.pdf"), key=lambda p: p.name.lower()):
    title = re.sub(r"\s+", " ", f.stem.replace("_", " ")).strip()
    items.append({"file": f.name, "title": title, "size": f.stat().st_size})

(root / "books.json").write_text(json.dumps(items, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"books/books.json: {len(items)} books")
