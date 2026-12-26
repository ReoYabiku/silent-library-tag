"""画面に出る文字だけを BIZ UDPGothic から抜き出す。文言を変えたら実行し直す。

  npm pack @fontsource/biz-udpgothic && tar xzf fontsource-biz-udpgothic-*.tgz
  pip install fonttools brotli
  python3 tools/subset-fonts.py package/files
"""
import pathlib, sys, tempfile
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

root, src = pathlib.Path(__file__).parent.parent, pathlib.Path(sys.argv[1])
text = "".join(p.read_text() for p in [root / "index.html", *root.glob("js/*.js")])
chars = {ord(c) for c in text if ord(c) > 126} | set(range(32, 127))
for weight in (400, 700):
    parts, have = [], set()
    for script in ("japanese", "latin"):
        font = TTFont(src / f"biz-udpgothic-{script}-{weight}-normal.woff2")
        want = (chars & set(font.getBestCmap())) - have
        have |= want
        opt = subset.Options(layout_features=[], hinting=False)
        opt.drop_tables += ["vhea", "vmtx", "VORG", "GSUB", "GPOS", "GDEF"]
        sub = subset.Subsetter(opt)
        sub.populate(unicodes=want)
        sub.subset(font)
        font.flavor = None
        parts.append(f"{tempfile.mkdtemp()}/{script}.ttf")
        font.save(parts[-1])
    out = Merger().merge(parts)
    out.flavor = "woff2"
    out.save(root / f"fonts/biz-{weight}.woff2")
    print(weight, len(have), "収録なし:", "".join(map(chr, sorted(chars - have))))
