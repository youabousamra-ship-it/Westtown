import numpy as np
from PIL import Image

DST = "/app/frontend/assets/images"

# 1) Login hero: real truck photo -> RGB jpg
truck = Image.open("/tmp/truck.webp").convert("RGB")
truck.save(f"{DST}/login-truck.jpg", quality=88)
print("login-truck.jpg", truck.size)

# 2) Splash + in-app logo: official logo (black bg) as-is (square)
logo = Image.open("/tmp/black2.png").convert("RGB")
logo.save(f"{DST}/splash-image.png")
logo.save(f"{DST}/logo.png")
print("splash-image.png / logo.png", logo.size)

# 3) App icon: crop the emblem (drop the AAA/phone tagline), center on black square
arr = np.array(logo)
# Work on the top ~64% to exclude the tagline row
region = arr[300:640, :, :]
nonblack = ~np.all(region < 30, axis=2)
ys, xs = np.where(nonblack)
y0, y1, x0, x1 = ys.min(), ys.max(), xs.min(), xs.max()
emblem = Image.fromarray(region[y0:y1 + 1, x0:x1 + 1])

def square_on_black(im, size, scale):
    ew, eh = im.size
    target_w = int(size * scale)
    target_h = int(target_w * eh / ew)
    if target_h > int(size * scale):
        target_h = int(size * scale)
        target_w = int(target_h * ew / eh)
    im2 = im.resize((target_w, target_h), Image.LANCZOS)
    canvas = Image.new("RGB", (size, size), (0, 0, 0))
    canvas.paste(im2, ((size - target_w) // 2, (size - target_h) // 2))
    return canvas

square_on_black(emblem, 1024, 0.98).save(f"{DST}/icon.png")
emblem.save(f"{DST}/logo-mark.png")
square_on_black(emblem, 1024, 0.72).save(f"{DST}/adaptive-icon.png")
square_on_black(emblem, 512, 0.98).save(f"{DST}/favicon.png")
print("icon.png / adaptive-icon.png / favicon.png saved; emblem size", emblem.size)
