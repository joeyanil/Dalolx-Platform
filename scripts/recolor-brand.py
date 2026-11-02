#!/usr/bin/env python3
"""One-off codemod (Phase 12): old warm/gold palette -> Dalolx Convergence-X brand palette. Case-insensitive, exact-token.
Kept in the repo so the mapping is reviewable and the change is reproducible. Does not touch SlideCommit.css (its own greys)."""
import re, pathlib
MAP = {
 "#121110":"#0B0E17", "#0b0a09":"#080A0F", "#1b1a18":"#121726", "#232220":"#181E31", "#2b2a27":"#1F2740", "#14120f":"#0F1422",
 "#f3f1ec":"#F4F7FC", "#b8b4aa":"#AAB4CC", "#8a857a":"#8793AE", "#d8d4c9":"#C9D1E2",
 "#d4a356":"#5CE3FC", "#e0b36a":"#7FEBFD", "#c99640":"#3FD2EE", "#e9c98a":"#9BEEFE",
 "#b8863a":"#5A7BFF", "#8f6526":"#3F4FE0",
 "#211f1b":"#0B0E17", "#1a1917":"#0B0E17", "#5c5850":"#4B556C", "#35322c":"#1B2236",
 "#f7f5ef":"#F6F8FC", "#f5f2eb":"#F6F8FC", "#fafaf8":"#F6F8FC",
}
RGBA = [(r"rgba\(\s*212\s*,\s*163\s*,\s*86\s*,", "rgba(92,227,252,"), (r"rgba\(\s*184\s*,\s*134\s*,\s*58\s*,", "rgba(90,123,255,"),
        (r"rgba\(\s*233\s*,\s*201\s*,\s*138\s*,", "rgba(155,238,254,")]
files = [p for root in ("src/components/marketing", "src/app") for p in pathlib.Path(root).rglob("*") if p.suffix in (".tsx", ".ts", ".css") and p.name != "SlideCommit.css"]
n = 0
for p in files:
    s = p.read_text(); o = s
    for old, new in MAP.items():
        s = re.sub(re.escape(old) + r"(?![0-9a-fA-F])", new, s, flags=re.I)
    for pat, rep in RGBA:
        s = re.sub(pat, rep, s)
    if s != o:
        p.write_text(s); n += 1
print("files changed:", n)
