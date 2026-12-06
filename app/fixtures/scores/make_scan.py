"""Make a 'phone scan' version of page 1 of the Beethoven fixture: 1.4 degree
skew, slight blur, uneven grey paper, sensor noise and JPEG compression.
Usage: python3 fixtures/scores/make_scan.py (from /app; needs pymupdf, pillow, numpy)."""
import io, os
import fitz, numpy as np
from PIL import Image, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__))
doc = fitz.open(os.path.join(HERE, "beethoven-op18-1-ii-violin1.pdf"))
pix = doc[0].get_pixmap(dpi=150, colorspace=fitz.csGRAY)
img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
img = img.rotate(1.4, resample=Image.BICUBIC, expand=False, fillcolor=255)
img = img.filter(ImageFilter.GaussianBlur(0.8))
a = np.asarray(img).astype(np.float32)
h, w = a.shape
yy, xx = np.mgrid[0:h, 0:w]
shade = 225 + 20 * (xx / w) - 15 * (yy / h)          # uneven lighting
a = a / 255.0 * shade
a += np.random.default_rng(7).normal(0, 6, a.shape)  # sensor noise
img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
buf = io.BytesIO(); img.save(buf, "JPEG", quality=55)
out = fitz.open(); page = out.new_page(width=612, height=792)
page.insert_image(page.rect, stream=buf.getvalue())
out.save(os.path.join(HERE, "beethoven-violin1-p1-phone-scan.pdf"))
print("ok")
