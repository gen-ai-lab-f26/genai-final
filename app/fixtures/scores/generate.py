"""Generate the measure-detection fixture PDFs.

IMSLP is not reachable from the build environment, so the fixtures are engraved
here from public-domain encodings shipped in the music21 corpus (Beethoven,
Haydn, Mozart string quartets). One instrumental part is extracted per piece and
engraved with Verovio to SVG, then printed to PDF with Chromium (Playwright).
A fourth fixture is a "phone scan" degradation of the first (skew, blur, noise,
JPEG) to exercise the flagging path.

Usage: python3 fixtures/scores/generate.py [key ...]   (from /app; needs music21, verovio,
pymupdf, pillow, numpy and Node + playwright for the SVG->PDF step)
With keys, only those fixtures are regenerated (the others keep their PDFs).

For every fixture, generated.json also records measures per system as Verovio laid
them out (counted from the SVG's system/measure groups): the answer key for pages
nobody counted by hand.
"""
import json, os, subprocess, sys, tempfile
import music21 as m21
import verovio

HERE = os.path.dirname(os.path.abspath(__file__))
ETUDE_KEY = "etude-pickup-multirest-violin"
PIECES = [
    ("beethoven-op18-1-ii-violin1", "beethoven/opus18no1/movement2.mxl", 0,
     "Beethoven - Quartet Op. 18 No. 1, II. Adagio - Violin I"),
    ("mozart-k80-i-cello", "mozart/k80/movement1.mxl", 3,
     "Mozart - String Quartet K. 80, I. Adagio - Violoncello"),
    ("haydn-op74-1-iii-viola", "haydn/opus74no1/movement3.mxl", 2,
     "Haydn - String Quartet Op. 74 No. 1, III. Menuetto - Viola"),
    (ETUDE_KEY, None, 0, ""),
    # piano (grand staff: two staves per system, barlines run through both)
    ("joplin-maple-leaf-rag-piano", "joplin/maple_leaf_rag.mxl", 0,
     "Joplin - Maple Leaf Rag - Piano"),
    ("schumann-clara-polonaise-op1-1-piano", "schumann_clara/polonaise_op1n1.mxl", 0,
     "Clara Schumann - Polonaise Op. 1 No. 1 - Piano"),
]

ETUDE_KEY = "etude-pickup-multirest-violin"

def etude_xml():
    """A short synthetic violin part (written for this repo, so public domain)
    with the cases the vision step has to handle: a pickup bar (m. 0),
    rehearsal letters, and a 12-bar multi-measure rest."""
    steps = "GABCDEFGAGFEDCBA"
    def note(i, dur="quarter", d=1):
        st = steps[i % len(steps)]; octv = 4 if st in "GAB" else 5
        return f"<note><pitch><step>{st}</step><octave>{octv}</octave></pitch><duration>{d}</duration><type>{dur}</type></note>"
    ms = []
    attrs = ("<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats>"
             "<beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>")
    ms.append(f'<measure number="0" implicit="yes">{attrs}{note(0)}</measure>')
    n = 1; k = 1
    def bar(extra=""):
        nonlocal n, k
        body = "".join(note(k + j) for j in range(4)); k += 3
        ms.append(f'<measure number="{n}">{extra}{body}</measure>'); n += 1
    reh = lambda L: f'<direction placement="above"><direction-type><rehearsal>{L}</rehearsal></direction-type></direction>'
    for i in range(10): bar()
    ms.append(f'<measure number="{n}"><attributes><measure-style><multiple-rest>12</multiple-rest></measure-style></attributes>'
              '<note><rest measure="yes"/><duration>4</duration></note></measure>'); n += 1
    for i in range(11):
        ms.append(f'<measure number="{n}"><note><rest measure="yes"/><duration>4</duration></note></measure>'); n += 1
    bar(reh("A"))
    for i in range(13): bar()
    bar(reh("B"))
    for i in range(15): bar()
    ms[-1] = ms[-1].replace("</measure>", '<barline location="right"><bar-style>light-heavy</bar-style></barline></measure>')
    return ('<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1">'
            '<movement-title>Etude with pickup and multi-measure rest - Violin</movement-title>'
            '<part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list>'
            '<part id="P1">' + "".join(ms) + "</part></score-partwise>"), n - 1

def engrave(key, path, part_idx, title):
    # Pull the part straight out of the corpus MusicXML (a music21 round-trip
    # fails on some tuplets), keeping only <score-part>/<part> number part_idx.
    import zipfile, xml.etree.ElementTree as ET
    if key == ETUDE_KEY:
        tmp = tempfile.mkdtemp(); xml = os.path.join(tmp, key + ".musicxml")
        text, last = etude_xml(); open(xml, "w").write(text)
        return render(xml), last + 1  # bars 0..last
    src = str(m21.corpus.getWork(path))
    with zipfile.ZipFile(src) as z:
        name = [n for n in z.namelist() if n.endswith(".xml") and not n.startswith("META")][0]
        root = ET.fromstring(z.read(name))
    plist = root.find("part-list")
    sps = plist.findall("score-part"); keep = sps[part_idx].get("id")
    for sp in sps:
        if sp.get("id") != keep: plist.remove(sp)
    for el in list(plist):
        if el.tag == "part-group": plist.remove(el)
    for pt in root.findall("part"):
        if pt.get("id") != keep: root.remove(pt)
    for tag in ("work", "movement-title", "credit"):
        for el in root.findall(tag): root.remove(el)
    mt = ET.Element("movement-title"); mt.text = title; root.insert(0, mt)
    part = root.find("part")
    tmp = tempfile.mkdtemp()
    xml = os.path.join(tmp, key + ".musicxml")
    ET.ElementTree(root).write(xml, encoding="utf-8", xml_declaration=True)
    return render(xml), len(part.findall("measure"))

def render(xml):
    tk = verovio.toolkit()
    # US letter at 150 dpi-ish units (verovio uses 1/10 mm *  scale); keep defaults readable
    tk.setOptions({"pageWidth": 2159, "pageHeight": 2794, "scale": 40,
                   "pageMarginLeft": 100, "pageMarginRight": 100,
                   "pageMarginTop": 80, "pageMarginBottom": 80,
                   "adjustPageHeight": False, "breaks": "auto",
                   "mnumInterval": 0, "header": "auto", "footer": "none",
                   "svgViewBox": True})
    tk.loadFile(xml)
    pages = tk.getPageCount()
    return [tk.renderToSVG(p + 1) for p in range(pages)]

def measures_per_system(svg):
    return [seg.count('class="measure') for seg in svg.split('class="system"')[1:]]

def main():
    only = set(sys.argv[1:])
    gen = os.path.join(HERE, "generated.json")
    meta = json.load(open(gen)) if only and os.path.exists(gen) else {}
    for key, path, idx, title in PIECES:
        if only and key not in only: continue
        svgs, n = engrave(key, path, idx, title)
        d = tempfile.mkdtemp()
        files = []
        for i, svg in enumerate(svgs):
            f = os.path.join(d, f"p{i+1}.svg"); open(f, "w").write(svg); files.append(f)
        out = os.path.join(HERE, key + ".pdf")
        subprocess.check_call(["node", os.path.join(HERE, "svg2pdf.mjs"), out] + files)
        meta[key] = {"title": title, "source": f"music21 corpus: {path} (part {idx})",
                     "pages": len(svgs), "musicxml_measures": n,
                     "measures_per_system": [measures_per_system(v) for v in svgs]}
        print(key, len(svgs), "pages", n, "measures in encoding")
    json.dump(meta, open(gen, "w"), indent=2)

if __name__ == "__main__":
    main()
