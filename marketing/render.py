import asyncio,pathlib
from playwright.async_api import async_playwright
d=pathlib.Path(__file__).parent
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        for n,w,h in [("brochure",1123,794),("presentation",1920,1080)]:
            pg=await b.new_page(viewport={"width":w,"height":h})
            await pg.goto(f"file://{d}/{n}.html");await pg.wait_for_timeout(800)
            await pg.pdf(path=str(d/f"Betterway-{n}.pdf"),width=f"{w}px",height=f"{h}px",print_background=True)
            await pg.screenshot(path=str(d/f"{n}-preview.png"))
        await b.close()
asyncio.run(main())
