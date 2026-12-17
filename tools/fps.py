import os
from playwright.sync_api import sync_playwright
os.environ["LD_LIBRARY_PATH"]="/workspace/.libs/root/usr/lib/x86_64-linux-gnu"
FPS = """() => new Promise(res => { let n=0; const t0=performance.now();
  function tick(){ n++; if(performance.now()-t0<1500) requestAnimationFrame(tick); else res(Math.round(n*1000/(performance.now()-t0))); }
  requestAnimationFrame(tick); })"""
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,h,label,dsf in [(390,844,"mobile",1),(1280,800,"desktop",1)]:
        ctx=b.new_context(viewport={"width":w,"height":h},device_scale_factor=dsf,is_mobile=(w<600),has_touch=(w<600))
        pg=ctx.new_page(); pg.goto("file:///workspace/work/orb_crafter/index.html"); pg.wait_for_timeout(400)
        pg.click("#btnNew"); pg.wait_for_timeout(300)
        pg.locator(".stance-card[data-stance='blood']").click(); pg.wait_for_timeout(400)
        pg.locator(".map-node.current").first.click(); pg.wait_for_timeout(800)
        print(label,"battle fps:", pg.evaluate(FPS))
        ctx.close()
    b.close()
