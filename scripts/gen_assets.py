import asyncio, os, base64
from dotenv import load_dotenv
from emergentintegrations.llm.chat import LlmChat, UserMessage
from PIL import Image
import io

load_dotenv("/app/backend/.env")
API_KEY = os.getenv("EMERGENT_LLM_KEY")
MODEL = "gemini-3.1-flash-image-preview"
OUT = "/tmp/gen"
os.makedirs(OUT, exist_ok=True)

ICON_PROMPT = (
    "A bold minimalist mobile APP ICON. Solid pure black (#000000) square background, "
    "edge to edge, no rounded corners. Centered a single flat vector emblem of a TOW TRUCK "
    "(flatbed wrecker with a hook) in bright amber (#F59E0B), thick clean strokes, brutalist, "
    "geometric, high contrast, industrial. The truck sits inside a subtle amber square frame. "
    "No text, no words, no letters. Generous padding around the emblem so it reads well as an app icon. "
    "Symmetrical, crisp, professional."
)
SPLASH_PROMPT = (
    "A minimalist mobile SPLASH SCREEN graphic on a solid pure black (#000000) square background. "
    "Centered: a bright amber (#F59E0B) flat vector TOW TRUCK emblem (flatbed wrecker with a hook), "
    "thick clean strokes, brutalist and geometric, high contrast, industrial. No text, no words. "
    "Lots of black negative space around the emblem, centered composition."
)

async def gen(prompt, name):
    chat = LlmChat(api_key=API_KEY, session_id=f"asset-{name}", system_message="You are an expert brand icon designer.")
    chat.with_model("gemini", MODEL).with_params(modalities=["image", "text"])
    _, images = await chat.send_message_multimodal_response(UserMessage(text=prompt))
    if not images:
        raise RuntimeError(f"No image returned for {name}")
    data = base64.b64decode(images[0]["data"])
    path = f"{OUT}/{name}.png"
    with open(path, "wb") as f:
        f.write(data)
    print(f"{name}: {images[0]['mime_type']} -> {path} ({len(data)} bytes)")
    return path

def square(path, size):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    m = min(w, h)
    im = im.crop(((w - m) // 2, (h - m) // 2, (w - m) // 2 + m, (h - m) // 2 + m))
    return im.resize((size, size), Image.LANCZOS)

def adaptive(path, size=1024, scale=0.62):
    # Foreground on black canvas with safe-zone padding for Android circular mask.
    base = Image.new("RGB", (size, size), (0, 0, 0))
    fg = square(path, int(size * scale))
    off = (size - fg.size[0]) // 2
    base.paste(fg, (off, off))
    return base

async def main():
    icon = await gen(ICON_PROMPT, "icon")
    splash = await gen(SPLASH_PROMPT, "splash")

    dst = "/app/frontend/assets/images"
    square(icon, 1024).save(f"{dst}/icon.png")
    adaptive(icon).save(f"{dst}/adaptive-icon.png")
    square(splash, 1024).save(f"{dst}/splash-image.png")
    square(icon, 512).save(f"{dst}/favicon.png")
    print("Saved icon.png, adaptive-icon.png, splash-image.png, favicon.png")

asyncio.run(main())
