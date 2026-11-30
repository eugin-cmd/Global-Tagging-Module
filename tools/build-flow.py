"""Build private-tags-flow.html from its source and the prototype's styles.

The flow page draws the real app screens, so it needs index.html's CSS (including
the embedded photo of Shera). Rather than keep a second copy by hand, this script
copies the CSS out of index.html into the source's placeholder.

Run from the repo root after changing index.html's styles or the flow source:
    python3 tools/build-flow.py
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
index = (ROOT / "index.html").read_text(encoding="utf-8")
src = (ROOT / "private-tags-flow.src.html").read_text(encoding="utf-8")

match = re.search(r"<style>\n(.*?)</style>", index, re.S)
if not match:
    raise SystemExit("No <style> block found in index.html")

marker = "/*@@APP_CSS@@*/"
if marker not in src:
    raise SystemExit("Placeholder " + marker + " missing from the flow source")

out = src.replace(marker, match.group(1))
(ROOT / "private-tags-flow.html").write_text(out, encoding="utf-8")
print("Wrote private-tags-flow.html (%d KB)" % (len(out.encode("utf-8")) // 1024))
