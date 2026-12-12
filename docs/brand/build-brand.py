"""Builds every logo and icon file of docs/brand/assets from one geometry.

The j-coche is drawn on Figtree Bold's own measures (1000 units per em):
stroke 152, 18° slant, its point at the j's descender (-215), its top at the
x-height with the round letters' overshoot, the dot the size and height of
the i's dot. "ustin" is Figtree Bold turned into outlines, tracking -0.02 em.

Usage (Python 3, with fonttools and Pillow):
  curl -L -o /tmp/Figtree.ttf "https://github.com/google/fonts/raw/main/ofl/figtree/Figtree%5Bwght%5D.ttf"
  python3 docs/brand/build-brand.py /tmp/Figtree.ttf docs/brand/assets
"""
import math, sys, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.basePen import BasePen
from PIL import Image, ImageDraw

FONT, OUT = sys.argv[1], sys.argv[2]
SAGE, SAGE_LIGHT, INK, PAPER, WHITE = "#4A6658", "#A9C2B4", "#1F2A25", "#F6F5F0", "#FFFFFF"

font = instantiateVariableFont(TTFont(FONT), {"wght": 700})
gs = font.getGlyphSet(); cmap = font.getBestCmap(); hmtx = font['hmtx']

# --- the calé j-coche, Figtree Bold units (1000/em), y up from the baseline
HALF, T = 76, math.tan(math.radians(18))
VERTEX = (0.0, -215 + HALF)
TOP = ((436 - VERTEX[1]) * T, 436.0)
ARM = (-(40 - VERTEX[1]) / math.tan(math.radians(48)), 40.0)
DOT = (TOP[0] + (656 - TOP[1]) * T, 656.0); DOT_R = 78
MARK_BOX = (ARM[0] - HALF, -215.0, DOT[0] + DOT_R, 734.0)   # ink bounds of the j: x0, y0, x1, y1
ADVANCE = max(TOP[0] + HALF, DOT[0] + DOT_R) + 48
TRACK = -20

def glyph_runs():
    x = ADVANCE; runs = []
    for ch in "ustin":
        g = cmap[ord(ch)]; runs.append((g, x)); x += hmtx[g][0] + TRACK
    return runs, x - TRACK

RUNS, WORD_RIGHT = glyph_runs()
WORD_BOX = (MARK_BOX[0], -215.0, WORD_RIGHT, 734.0)

# --- SVG
def svg_mark(color, stroke=152, dot=DOT_R):
    p = lambda pt: f"{pt[0]:.1f} {-pt[1]:.1f}"
    return (f'<path d="M{p(ARM)}L{p(VERTEX)}L{p(TOP)}" fill="none" stroke="{color}" stroke-width="{stroke}" '
            f'stroke-linecap="round" stroke-linejoin="round"/>'
            f'<circle cx="{DOT[0]:.1f}" cy="{-DOT[1]:.1f}" r="{dot}" fill="{color}"/>')

def svg_word(color):
    d = []
    for g, x in RUNS:
        pen = SVGPathPen(gs); gs[g].draw(TransformPen(pen, (1, 0, 0, -1, x, 0))); d.append(pen.getCommands())
    return f'<path d="{" ".join(d)}" fill="{color}"/>'

def write_svg(name, box, body, pad=0):
    x0, y0, x1, y1 = box
    vb = f"{x0-pad:.0f} {-y1-pad:.0f} {x1-x0+2*pad:.0f} {y1-y0+2*pad:.0f}"
    open(os.path.join(OUT, name), "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{body}</svg>\n')

def write_icon_svg(name, bg, fg, rounded):
    side = 1000; h = MARK_BOX[3] - MARK_BOX[1]; k = side * 0.62 / h
    cx = (MARK_BOX[0] + MARK_BOX[2]) / 2; cy = (MARK_BOX[1] + MARK_BOX[3]) / 2
    rx = f' rx="{side*0.225:.0f}"' if rounded else ""
    body = (f'<rect width="{side}" height="{side}"{rx} fill="{bg}"/>'
            f'<g transform="translate({side/2:.1f} {side/2:.1f}) scale({k:.5f}) translate({-cx:.1f} {cy:.1f})">{svg_mark(fg)}</g>')
    open(os.path.join(OUT, name), "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {side} {side}">{body}</svg>\n')

# --- PNG, drawn from the same geometry (4x supersampled)
class FlatPen(BasePen):
    def __init__(self, gs, tf): super().__init__(gs); self.tf = tf; self.polys = []; self.cur = []
    def _moveTo(self, p): self.cur = [self.tf(p)]
    def _lineTo(self, p): self.cur.append(self.tf(p))
    def _curveToOne(self, p1, p2, p3):
        p0 = self._getCurrentPoint()
        for i in range(1, 17):
            t = i / 16; a = (1-t)**3; b = 3*(1-t)**2*t; c = 3*(1-t)*t**2; d = t**3
            self.cur.append(self.tf((a*p0[0]+b*p1[0]+c*p2[0]+d*p3[0], a*p0[1]+b*p1[1]+c*p2[1]+d*p3[1])))
    def _qCurveToOne(self, p1, p2):
        p0 = self._getCurrentPoint()
        for i in range(1, 17):
            t = i / 16; a = (1-t)**2; b = 2*(1-t)*t; c = t**2
            self.cur.append(self.tf((a*p0[0]+b*p1[0]+c*p2[0], a*p0[1]+b*p1[1]+c*p2[1])))
    def _closePath(self): self.polys.append(self.cur); self.cur = []
    _endPath = _closePath

def draw_mark(dr, tf, k, color, stroke=152, dot=DOT_R):
    w = stroke * k / 2
    pts = [tf(ARM), tf(VERTEX), tf(TOP)]
    for a, b in zip(pts, pts[1:]):
        dx, dy = b[0]-a[0], b[1]-a[1]; n = math.hypot(dx, dy); ox, oy = -dy/n*w, dx/n*w
        dr.polygon([(a[0]+ox, a[1]+oy), (b[0]+ox, b[1]+oy), (b[0]-ox, b[1]-oy), (a[0]-ox, a[1]-oy)], fill=color)
    for p in pts: dr.ellipse([p[0]-w, p[1]-w, p[0]+w, p[1]+w], fill=color)
    c = tf(DOT); r = dot * k; dr.ellipse([c[0]-r, c[1]-r, c[0]+r, c[1]+r], fill=color)

def draw_word(dr, tf_for, color):
    for g, x in RUNS:
        pen = FlatPen(gs, tf_for(x)); gs[g].draw(pen)
        for poly in pen.polys: dr.polygon(poly, fill=color)

def png_logo(name, width, mark_color, word_color, pad_ratio=0.06):
    x0, y0, x1, y1 = WORD_BOX; ss = 4
    W = width * ss; pad = W * pad_ratio; k = (W - 2*pad) / (x1 - x0); H = int((y1 - y0) * k + 2*pad)
    img = Image.new("RGBA", (int(W), H), (0, 0, 0, 0)); dr = ImageDraw.Draw(img)
    base = lambda p: (pad + (p[0] - x0) * k, pad + (y1 - p[1]) * k)
    draw_mark(dr, base, k, mark_color)
    draw_word(dr, lambda gx: (lambda p: base((p[0] + gx, p[1]))), word_color)
    img.resize((width, round(H / ss)), Image.LANCZOS).save(os.path.join(OUT, name))

def icon_image(size, bg, fg, rounded, fill=0.62, stroke=152, dot=DOT_R, circle=False):
    ss = 8 if size < 64 else 4; S = size * ss
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0)); dr = ImageDraw.Draw(img)
    if bg:
        if circle: dr.ellipse([0, 0, S-1, S-1], fill=bg)
        elif rounded: dr.rounded_rectangle([0, 0, S-1, S-1], radius=S*0.225, fill=bg)
        else: dr.rectangle([0, 0, S, S], fill=bg)
    h = MARK_BOX[3] - MARK_BOX[1]; k = S * fill / h
    cx = (MARK_BOX[0] + MARK_BOX[2]) / 2; cy = (MARK_BOX[1] + MARK_BOX[3]) / 2
    tf = lambda p: (S/2 + (p[0] - cx) * k, S/2 - (p[1] - cy) * k)
    draw_mark(dr, tf, k, fg, stroke, dot)
    return img.resize((size, size), Image.LANCZOS)

# SVG files
write_svg("justin-logo.svg", WORD_BOX, svg_mark(SAGE) + svg_word(INK))
write_svg("justin-logo-on-dark.svg", WORD_BOX, svg_mark(SAGE_LIGHT) + svg_word(PAPER))
write_svg("justin-logo-ink.svg", WORD_BOX, svg_mark(INK) + svg_word(INK))
write_svg("justin-logo-white.svg", WORD_BOX, svg_mark(WHITE) + svg_word(WHITE))
write_svg("justin-mark.svg", MARK_BOX, svg_mark(SAGE))
write_icon_svg("justin-icon.svg", SAGE, PAPER, rounded=False)
write_icon_svg("justin-icon-rounded.svg", SAGE, PAPER, rounded=True)
write_icon_svg("justin-icon-dark.svg", INK, SAGE_LIGHT, rounded=False)

# PNG files
png_logo("justin-logo.png", 2000, SAGE, INK)
png_logo("justin-logo-on-dark.png", 2000, SAGE_LIGHT, PAPER)
png_logo("justin-logo-white.png", 2000, WHITE, WHITE)
for s in (1024, 512, 192):
    icon_image(s, SAGE, PAPER, rounded=False).save(os.path.join(OUT, f"justin-icon-{s}.png"))
icon_image(180, SAGE, PAPER, rounded=False).save(os.path.join(OUT, "apple-touch-icon.png"))
# WhatsApp profile: 640 square, cropped to a circle by WhatsApp: the mark stays well inside
icon_image(640, SAGE, PAPER, rounded=False, fill=0.56).save(os.path.join(OUT, "justin-whatsapp-profile.png"))
# favicons: bigger mark, thicker stroke so it holds at 16 and 32
f16 = icon_image(16, SAGE, PAPER, rounded=True, fill=0.82, stroke=200, dot=100)
f32 = icon_image(32, SAGE, PAPER, rounded=True, fill=0.78, stroke=180, dot=92)
f48 = icon_image(48, SAGE, PAPER, rounded=True, fill=0.74, stroke=165, dot=84)
f32.save(os.path.join(OUT, "favicon-32.png")); f16.save(os.path.join(OUT, "favicon-16.png"))
f48.save(os.path.join(OUT, "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)], append_images=[f16, f32])
print("ok")
