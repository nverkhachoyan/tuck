# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.60.1", "skia-pathops==0.8.0.post2"]
# ///
"""Draws assets/fonts/TuckIcons.ttf: `uv run scripts/build-tool-icons.py`.

Each icon lives on a 24 x 24 square grid (y down) at ~1.7 px rounded stroke
weight to match Ionicons across the editor toolbar. Code points live in
`editor/controls/ToolGlyph.tsx`.
"""

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from pathops import LineCap, LineJoin, Path as Shape

SIZE = 24
UNITS = 40
OUT = Path(__file__).parent.parent / "assets/fonts/TuckIcons.ttf"


def rounded_rect(x, y, w, h, r):
    return (
        f"M{x + r} {y}"
        f"H{x + w - r}A{r} {r} 0 0 1 {x + w} {y + r}"
        f"V{y + h - r}A{r} {r} 0 0 1 {x + w - r} {y + h}"
        f"H{x + r}A{r} {r} 0 0 1 {x} {y + h - r}"
        f"V{y + r}A{r} {r} 0 0 1 {x + r} {y}Z"
    )


def fill(d):
    shape = Shape()
    parse_path(d, shape.getPen())
    return shape


def stroke(d, width=1.7):
    shape = fill(d)
    shape.stroke(width, LineCap.ROUND_CAP, LineJoin.ROUND_JOIN, 4)
    return shape


GLYPHS = {
    0xE101: (
        "select",
        [stroke("M6.5 4.2V19.8L10.9 15.6H17.5L6.5 4.2Z", 1.8)],
    ),
    0xE102: (
        "shapes",
        [
            stroke(rounded_rect(3.5, 10, 10.5, 10.5, 2.2), 1.7),
            stroke("M9.02 10A5.5 5.5 0 1 1 14 14.98", 1.7),
        ],
    ),
    0xE103: (
        "redact",
        [
            stroke(rounded_rect(3.5, 3.5, 17, 17, 3.2), 1.65),
            fill(rounded_rect(6.5, 6.5, 3.7, 3.7, 0.6)),
            fill(rounded_rect(13.8, 6.5, 3.7, 3.7, 0.6)),
            fill(rounded_rect(10.15, 10.15, 3.7, 3.7, 0.6)),
            fill(rounded_rect(6.5, 13.8, 3.7, 3.7, 0.6)),
            fill(rounded_rect(13.8, 13.8, 3.7, 3.7, 0.6)),
        ],
    ),
}


def draw(shapes):
    glyph = TTGlyphPen(None)
    flip = (UNITS, 0, 0, -UNITS, 0, SIZE * UNITS)
    pen = TransformPen(Cu2QuPen(glyph, 0.5), flip)
    for shape in shapes:
        shape.convertConicsToQuads()
        shape.simplify(fix_winding=True)
        shape.convertConicsToQuads()
        shape.draw(pen)
    return glyph.glyph()


names = [name for name, _ in GLYPHS.values()]
glyphs = {".notdef": TTGlyphPen(None).glyph()}
glyphs |= {name: draw(shapes) for name, shapes in GLYPHS.values()}

font = FontBuilder(SIZE * UNITS, isTTF=True)
font.setupGlyphOrder([".notdef", *names])
font.setupCharacterMap({code: name for code, (name, _) in GLYPHS.items()})
font.setupGlyf(glyphs)
font.setupHorizontalMetrics(
    {
        name: (
            SIZE * UNITS,
            font.font["glyf"][name].xMin if glyphs[name].numberOfContours else 0,
        )
        for name in glyphs
    }
)
ascent = SIZE * UNITS
font.setupHorizontalHeader(ascent=ascent, descent=0)
font.setupNameTable(
    {
        "familyName": "Tuck Tool Icons",
        "styleName": "Regular",
        "psName": "TuckToolIcons",
    }
)
font.setupOS2(
    sTypoAscender=ascent,
    sTypoDescender=0,
    sTypoLineGap=0,
    usWinAscent=ascent,
    usWinDescent=0,
)
font.setupPost()
# Fixed, so building the same shapes again gives the same file.
font.font["head"].created = font.font["head"].modified = 0
font.font.recalcTimestamp = False
font.save(OUT)
print(OUT, OUT.stat().st_size, "bytes")
