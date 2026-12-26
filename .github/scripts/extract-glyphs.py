"""Turn the characters used in the profile artwork into SVG outlines.

GitHub shows SVGs as plain images, which cannot load web fonts, so the mincho headings are drawn from
outlines instead. Run this again only when a heading or the hero needs a character that glyphs.json lacks:

    uv run --with fonttools python .github/scripts/extract-glyphs.py ShipporiMincho-Regular.ttf "CormorantGaramond[wght].ttf"

Both fonts are on Google Fonts under the SIL Open Font License 1.1.
"""

import json
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ASCII = "".join(chr(code) for code in range(0x20, 0x7F))
MINCHO = ASCII + "·—»響けコードの現在楽章小さな一歩を確かなきへ、。！"
VERTICAL = "、。ー"
FIGURES = "0123456789.,%"


def substitutions(font, feature):
    """Single substitutions of one OpenType feature, as {glyph name: glyph name}."""
    table = font["GSUB"].table
    lookups = {
        index
        for record in table.FeatureList.FeatureRecord
        if record.FeatureTag == feature
        for index in record.Feature.LookupListIndex
    }
    result = {}
    for index in lookups:
        for subtable in table.LookupList.Lookup[index].SubTable:
            subtable = getattr(subtable, "ExtSubTable", subtable)
            result.update(getattr(subtable, "mapping", None) or {})
    return result


def outline(font, name):
    glyphs = font.getGlyphSet()
    pen = SVGPathPen(glyphs, ntos=lambda value: str(round(value)))
    glyphs[name].draw(pen)
    return [round(glyphs[name].width), pen.getCommands()]


def main(mincho_path, latin_path):
    mincho = TTFont(mincho_path)
    names = mincho.getBestCmap()
    vertical = substitutions(mincho, "vert")
    missing = [char for char in MINCHO if ord(char) not in names]
    if missing:
        raise SystemExit(f"Shippori Mincho has no glyph for: {''.join(missing)}")

    latin = instantiateVariableFont(TTFont(latin_path), {"wght": 500})
    latin_names = latin.getBestCmap()
    lining = substitutions(latin, "lnum")
    tabular = substitutions(latin, "tnum")

    def figure(char):
        name = latin_names[ord(char)]
        name = lining.get(name, name)
        return outline(latin, tabular.get(name, name))

    data = {
        "mincho": {
            "unitsPerEm": mincho["head"].unitsPerEm,
            "glyphs": {char: outline(mincho, names[ord(char)]) for char in dict.fromkeys(MINCHO)},
            "vertical": {
                char: outline(mincho, vertical[names[ord(char)]])
                for char in VERTICAL
                if names[ord(char)] in vertical
            },
        },
        "figures": {
            "unitsPerEm": latin["head"].unitsPerEm,
            "glyphs": {char: figure(char) for char in FIGURES},
        },
    }
    target = Path(__file__).with_name("glyphs.json")
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{target.name}: {target.stat().st_size // 1024} KB, digit widths",
          {data["figures"]["glyphs"][digit][0] for digit in "0123456789"}, "vertical", list(data["mincho"]["vertical"]))


main(*sys.argv[1:3])
