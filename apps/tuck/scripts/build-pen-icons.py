# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.60.1", "skia-pathops==0.8.0.post2"]
# ///
"""Draws assets/fonts/PenIcons.ttf: `uv run scripts/build-pen-icons.py`.

Each icon is 36 x 52, y down. An icon with a colored tip has two glyphs, drawn
one over the other: the tip's fill, then everything in ink. Their code points
are in `editor/controls/PenGlyph.tsx`.
"""

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from pathops import LineCap, LineJoin, Path as Shape

WIDTH, HEIGHT = 36, 52
UNITS = 20
OUTLINE = 1.6
OUT = Path(__file__).parent.parent / "assets/fonts/PenIcons.ttf"

NIB = "M18 2C19.4 11 27 16.5 28.4 23.5L24.6 34.6H11.4L7.6 23.5C9 16.5 16.6 11 18 2Z"
CHISEL = "M12.6 12.4L23.4 4.2V17.6H12.6Z"
BULLET = "M13 17.6V9.5A5 5 0 0 1 23 9.5V17.6Z"
TUBE = "M13.4 26V13.6A4.6 4.6 0 0 1 22.6 13.6V26Z"
RUBBER = "M9 19.4V10A5 5 0 0 1 14 5H22A5 5 0 0 1 27 10V19.4Z"
LOW_RUBBER = "M9 26.4V19A5 5 0 0 1 14 14H22A5 5 0 0 1 27 19V26.4Z"


def barrel(x, width):
    return f"M{x} 37H{x + width}V42.5H{x}ZM{x} 44.8H{x + width}V52H{x}Z"


def fill(d):
    shape = Shape()
    parse_path(d, shape.getPen())
    return shape


def stroke(d, width=OUTLINE):
    shape = fill(d)
    shape.stroke(width, LineCap.ROUND_CAP, LineJoin.ROUND_JOIN, 4)
    return shape


GLYPHS = {
    0xE001: ("pen", [
        stroke(NIB),
        stroke("M18 10V22"),
        fill("M18 21.7A2.3 2.3 0 0 1 18 26.3A2.3 2.3 0 0 1 18 21.7Z"),
        fill(barrel(11, 14)),
    ]),
    0xE002: ("marker", [
        stroke(CHISEL),
        fill("M11.8 20H24.2L28 27.5V34.6H8V27.5Z"),
        fill(barrel(8, 20)),
    ]),
    0xE003: ("ink", [
        stroke(BULLET),
        fill("M12.2 20H23.8L26.5 34.6H9.5Z"),
        fill(barrel(9.5, 17)),
    ]),
    0xE004: ("neon", [
        stroke(TUBE),
        stroke("M18 5.4V2M10.6 8.6L8 6M25.4 8.6L28 6M8.6 15.4H5M27.4 15.4H31", 1.8),
        fill("M11 28.2H25V34.6H11Z"),
        fill(barrel(11, 14)),
    ]),
    0xE005: ("eraser", [stroke(RUBBER), fill("M8.2 22H27.8V52H8.2Z")]),
    0xE006: ("strokeEraser", [
        stroke("M5 8.5C8 2 12 2 14.5 6C17 10 21 10 24 6C27 2 29 3 31 5", 2.2),
        stroke(LOW_RUBBER),
        fill("M8.2 29H27.8V52H8.2Z"),
    ]),
    0xE011: ("penTip", [fill(NIB)]),
    0xE012: ("markerTip", [fill(CHISEL)]),
    0xE013: ("inkTip", [fill(BULLET)]),
    0xE014: ("neonTip", [fill(TUBE)]),
}


def draw(shapes):
    glyph = TTGlyphPen(None)
    flip = (UNITS, 0, 0, -UNITS, 0, HEIGHT * UNITS)
    pen = TransformPen(Cu2QuPen(glyph, 0.5), flip)
    # One at a time: joined, the nib's slit loses its winding and the nib fills in.
    for shape in shapes:
        shape.convertConicsToQuads()
        shape.simplify(fix_winding=True)
        shape.convertConicsToQuads()
        shape.draw(pen)
    return glyph.glyph()


names = [name for name, _ in GLYPHS.values()]
glyphs = {".notdef": TTGlyphPen(None).glyph()}
glyphs |= {name: draw(shapes) for name, shapes in GLYPHS.values()}

font = FontBuilder(HEIGHT * UNITS, isTTF=True)
font.setupGlyphOrder([".notdef", *names])
font.setupCharacterMap({code: name for code, (name, _) in GLYPHS.items()})
font.setupGlyf(glyphs)
font.setupHorizontalMetrics(
    {name: (WIDTH * UNITS, font.font["glyf"][name].xMin if glyphs[name].numberOfContours else 0)
     for name in glyphs}
)
ascent = HEIGHT * UNITS
font.setupHorizontalHeader(ascent=ascent, descent=0)
font.setupNameTable({"familyName": "Tuck Pen Icons", "styleName": "Regular", "psName": "TuckPenIcons"})
font.setupOS2(sTypoAscender=ascent, sTypoDescender=0, sTypoLineGap=0, usWinAscent=ascent, usWinDescent=0)
font.setupPost()
# Fixed, so building the same shapes again gives the same file.
font.font["head"].created = font.font["head"].modified = 0
font.font.recalcTimestamp = False
font.save(OUT)
print(OUT, OUT.stat().st_size, "bytes")
