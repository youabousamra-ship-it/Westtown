import numpy as np
from PIL import Image

DST = "/app/frontend/assets/images"

def load_fullbleed(path):
    im = Image.open(path).convert("RGB")
    arr = np.array(im)
    # mask of non-white pixels (content = black square + amber)
    nonwhite = ~np.all(arr > 235, axis=2)
    ys, xs = np.where(nonwhite)
    y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
    im = im.crop((x0, y0, x1 + 1, y1 + 1))
    arr = np.array(im)
    # force any remaining near-white (rounded-corner remnants) to pure black
    white = np.all(arr > 235, axis=2)
    arr[white] = [0, 0, 0]
    return Image.fromarray(arr)

def square(im, size):
    w, h = im.size
    m = max(w, h)
    canvas = Image.new("RGB", (m, m), (0, 0, 0))
    canvas.paste(im, ((m - w) // 2, (m - h) // 2))
    return canvas.resize((size, size), Image.LANCZOS)

def adaptive(im, size=1024, scale=0.60):
    base = Image.new("RGB", (size, size), (0, 0, 0))
    fg = square(im, int(size * scale))
    off = (size - fg.size[0]) // 2
    base.paste(fg, (off, off))
    return base

icon = load_fullbleed("/tmp/gen/icon.png")
splash = load_fullbleed("/tmp/gen/splash.png")

square(icon, 1024).save(f"{DST}/icon.png")
adaptive(icon).save(f"{DST}/adaptive-icon.png")
square(splash, 1024).save(f"{DST}/splash-image.png")
square(icon, 512).save(f"{DST}/favicon.png")
print("Reprocessed full-bleed assets saved.")
