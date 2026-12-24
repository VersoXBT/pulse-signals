"""Verify the public demo with Playwright, using fictional data and no extension."""

import argparse
import re
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
LOCAL_URL = "http://127.0.0.1:8000/"


def serve_offline(route):
    request = route.request
    url = urlparse(request.url)
    path = (ROOT / (url.path.lstrip("/") or "index.html")).resolve()
    if (request.method == "GET" and url.netloc == urlparse(LOCAL_URL).netloc
            and path.is_relative_to(ROOT) and path.is_file()):
        route.fulfill(path=path)
    else:
        route.abort()


def check(page, url):
    errors = []
    assets = set()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.on("request", lambda r: assets.add(Path(urlparse(r.url).path).name))
    page.on("request", lambda r: errors.append(r.url)
            if r.method != "GET" or urlparse(r.url).netloc != urlparse(url).netloc else None)
    # Confirm playback itself, not just the MP3 request or the hover style.
    # The probe runs in the disposable, muted test browser only.
    page.add_init_script("""
        window.soundSamples = 0;
        const oldConnect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function(target,...args) {
          const out = oldConnect.call(this, target,...args);
          if(target === this.context.destination) {
            const meter = this.context.createAnalyser();
            oldConnect.call(this, meter);
            const data = new Float32Array(meter.fftSize);
            let tries = 0;
            const id = setInterval(() => {
              meter.getFloatTimeDomainData(data);
              if (data.some(value=>Math.abs(value)>.001)) {
                window.soundSamples++;
                clearInterval(id);
              } else if (++tries>50) clearInterval(id);
            },10);
          }
          return out;
        };
        document.addEventListener("playing",e => {
          if (!e.target.paused && e.target.volume && !e.target.muted) window.soundSamples++;
        },true);
        const originalPlay=HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function(...args) {
          if (!this.isConnected) this.addEventListener("playing", () => {
            if (!this.paused && this.volume && !this.muted) window.soundSamples++;
          }, {once:true});
          return originalPlay.apply(this,args);
        };
    """)
    page.goto(url, wait_until="domcontentloaded")
    page.evaluate('if (document.querySelector("#feed-status").innerText !== "Paused") document.querySelector("#pause").click()')
    page.set_default_timeout(12000)
    button = page.locator("#play")
    layer = page.locator("#rows [data-apfx-overlay]")
    current = page.locator(".token[aria-pressed=true]")
    expect(page.locator("a.credit")).to_have_count(2)
    for link in page.locator("a.credit").all():
        expect(link).to_have_attribute("href", "https://x.com/0xVerso")
        expect(link).to_have_text("Vibed by @0xVerso")
    expect(page.locator("#zip")).to_have_attribute(
        "href", "https://github.com/VersoXBT/pulse-signals/releases/latest")
    expect(page.locator(".preview-link")).to_contain_text("v1.23.1 preview")
    assert page.locator('a[href^="#"]').evaluate_all(
        "links => links.every(link => document.getElementById(link.hash.slice(1)))")

    expect(page.locator("#audio")).to_have_attribute("aria-pressed", "true")
    expect(page.locator("[data-source]")).to_have_count(2)
    expect(page.locator("[data-source=group]")).to_have_count(0)
    page.locator("#audio").click()
    expect(layer).to_have_attribute("data-effect", "focus")
    expect(page.locator("#rows .token-list")).to_have_count(1)
    expect(page.locator(".market-head h3")).to_have_text("New Pairs")
    expect(page.locator("#rows [data-apfx-dev=flow] .apfx-d-number")).to_have_text("100%")
    expect(page.locator("#preview")).to_contain_text("17 serial deployers")
    for style in ["pulse","steps","flow"]:
        page.locator(f".meter-modes [data-style={style}]").click()
        expect(page.locator("#rows [data-apfx-dev]")).to_have_attribute("data-apfx-dev",style)
        expect(page.locator("#rows [data-apfx-sides]")).to_have_attribute("data-apfx-sides",style)
    assert not any(t in page.locator("body").inner_text() for t in ["Base","Final Stretch","Migrated","Reading a token card","Developer"])
    expect(page.locator(".chart")).to_have_count(0)
    expect(page.locator("#rows [data-apfx-sides=flow]").first).to_be_visible()
    for width, height in [(1366, 768), (1280, 720), (912, 768), (390, 844)]:
        page.set_viewport_size({"width": width, "height": height})
        expect(button).to_be_in_viewport(ratio=0.99)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".token").evaluate_all("""rows => rows.every(row => {
          const frame = row.getBoundingClientRect();
          return [...row.querySelectorAll('img, .pair b, .apfx-d-meter, .market')].every(el => {
            const box = el.getBoundingClientRect();
            return !box.width || (box.top >= frame.top && box.bottom <= frame.bottom &&
              box.left >= frame.left && box.right <= frame.right);
          });
        })""")
    page.set_viewport_size({"width": 1366, "height": 768})

    expect(page.locator(".legend")).to_contain_text("Vamped")
    expect(page.locator("#rows .thumb:has([data-apfx-mark=vamp])").first).to_have_attribute("title",re.compile("^Vamped"))
    expect(layer.locator(".apfx-name")).to_have_text("Cented")
    expect(layer.locator("[data-portrait='23'] [data-platform=axiom]")).to_have_count(1)
    for index, (name, platform, pos) in enumerate([("Cented","axiom",23), ("Unipcs","fomo",2), ("Thokani","pump",7)]):
        expect(page.locator("#examples button").nth(index)).to_contain_text(name)
        expect(page.locator("#examples button").nth(index).locator(
            f"[data-portrait='{pos}'] [data-platform={platform}]")).to_have_count(1)
    page.locator("#animation-button").click()
    for item in ["rise","fade","slide","focus","echo","spill","edge","wave","scatter"]:
        page.locator("#animation-opt-"+item).hover()
        expect(layer).to_have_attribute("data-effect", item)
        expect(page.locator("#animation")).to_have_value("focus")
        expect(page.locator("#animation-list")).to_be_visible()
    page.keyboard.press("Escape")
    expect(layer).to_have_attribute("data-effect","focus")
    page.locator("#animation-button").click()
    page.keyboard.press("Home")
    expect(layer).to_have_attribute("data-effect","rise")
    page.keyboard.press("Enter")
    expect(page.locator("#animation")).to_have_value("rise")
    page.locator("#animation").select_option("echo")
    page.locator("#cue-button").click()
    for name in ["glass","bell","tone","hit","bass","whoosh","itsOver"]:
        page.evaluate("window.soundSamples = 0")
        page.locator("#cue-opt-"+name).hover()
        for _ in range(65):
            page.wait_for_timeout(35)
            if page.evaluate("window.soundSamples > 0"): break
        else: raise AssertionError((name, page.locator("#result").inner_text()))
        expect(page.locator("#cue")).to_have_value("tone")
        expect(page.locator("#audio")).to_have_attribute("aria-pressed","false")
    page.keyboard.press("Escape")
    expect(page.locator("#cue-list")).to_be_hidden()
    import io, wave
    def upload(name, seconds):
        stream = io.BytesIO()
        with wave.open(stream, "wb") as audio:
            audio.setparams((1, 2, 8000, 0, "NONE", "not compressed"))
            audio.writeframes(bytes(round(seconds * 16000)))
        page.locator("#cue-file").set_input_files({"name": name, "mimeType": "audio/wav", "buffer": stream.getvalue()})
        expect(page.locator("#cue-button")).to_have_text(name)
        expect(page.locator("#cue-hint")).to_have_text(f"Local clip · {min(3, seconds)} s")
    upload("buy.wav", 7)
    page.locator("#cue-file").set_input_files({"name":"broken.wav", "mimeType":"audio/wav", "buffer":b"no"})
    expect(page.locator("#cue-hint")).to_have_text("Cannot read audio")
    expect(page.locator("#cue-button")).to_have_text("buy.wav")
    page.locator("#sample-seq").click()
    expect(page.locator("#sample-seq")).to_have_text(re.compile(r"^[234]/4$"))
    page.locator("#sample-seq").click()
    page.locator("#sell").click()
    expect(page.locator("#cue")).to_have_value("hit")
    upload("sell.wav", 0.5)
    page.locator("#buy").click()
    expect(page.locator("#cue-button")).to_have_text("buy.wav")
    page.locator("#cue-remove").click()
    expect(page.locator("#cue")).to_have_value("tone")
    page.locator("#sell").click()
    expect(page.locator("#cue-button")).to_have_text("sell.wav")
    page.locator("#cue-remove").click()
    expect(page.locator("#cue")).to_have_value("hit")
    page.locator("#buy").click()
    print("PASS custom clips, replacement failure, combo playback, trimming, independent sides and removal")
    print("PASS KOL profiles and source badges, 9 hover previews, keyboard, all 7 audible cues without committing")
    def replay(side, effect):
        name = layer.locator(".apfx-name").text_content()
        ticker = current.locator(".pair b").text_content()
        button.click()
        expect(button).to_have_attribute("data-state", side)
        expect(button).to_contain_text(ticker)
        expect(layer).to_have_count(1)
        expect(layer).to_have_attribute("data-side", side)
        expect(layer.locator('.apfx-amount svg[aria-label="SOL"]')).to_be_visible()
        expect(page.locator('#result .apfx-sol')).to_have_count(1)
        expect(layer).to_have_attribute("data-effect", effect)
        expect(layer.locator(".apfx-name")).not_to_have_text(name)
        expect(current).to_be_in_viewport(ratio=0.98)
        expect(button).to_be_in_viewport(ratio=0.98)
        assert layer.locator(".apfx-chip").evaluate(
            "chip => chip.getAnimations().some(a => a.playState === 'running')"
        )
        expect(layer.locator("canvas")).to_have_count(0)

    assert page.locator("#animation option").evaluate_all("opts => opts.map(o => o.value)") == [
        "rise", "fade", "slide", "focus", "echo", "spill", "edge", "wave", "scatter"]
    expect(page.locator("#cue")).to_have_value("tone")
    expect(page.locator("#cue option")).to_have_count(7)
    def visible_menus():
        for field in ("#animation", "#cue"):
            assert page.locator(field).evaluate("e => e.clientWidth > 124 && e.offsetLeft >= 0")
    visible_menus()
    for cue in ("glass", "bass", "whoosh", "bell"):
        page.locator("#cue").select_option(cue)
        page.locator("#sample-seq").click()
        expect(page.locator("#sample-seq")).to_have_text(re.compile(r"^[234]/4$"))
        page.locator("#sample-seq").click()
        expect(page.locator("#sample-seq")).to_have_text("×4")
        expect(page.locator("#audio")).to_have_attribute("aria-pressed", "false")
    replay("buy", "echo")
    replay("buy", "echo")
    page.locator("#animation").select_option("focus")
    expect(layer).to_have_attribute("data-effect", "focus", timeout=15000)
    replay("buy", "focus")
    page.locator("#volume").fill("34")
    page.locator("#sell").click()
    expect(layer).to_have_attribute("data-effect", "focus", timeout=15000)
    expect(page.locator("#cue")).to_have_value("hit")
    expect(page.locator("#volume")).to_have_value("100")
    page.locator("#volume").fill("67")
    page.locator("#buy").click()
    expect(page.locator("#volume")).to_have_value("34")
    page.locator("#sell").click()
    expect(page.locator("#volume")).to_have_value("67")
    replay("sell", "focus")
    expect(button).to_have_text("Play sell alert")
    expect(layer).to_have_attribute("data-still", "")
    print("PASS repeat clicks, changing sides during playback, separate volumes and Focus")

    page.locator("#sell").click()
    page.locator('[data-source="developer"]').click()
    expect(layer).to_have_attribute("data-side", "sell")
    expect(layer).to_have_attribute("data-apfx-dev-trade", "")
    expect(page.locator('[data-source="developer"]')).to_have_attribute("aria-pressed", "true")
    page.locator("[data-example=repeat]").click()
    expect(page.locator("#result")).to_contain_text("Vamped")
    expect(page.locator("#rows [data-apfx-mark=original]")).to_have_attribute("data-apfx-flip", "")
    expect(page.locator("#rows [data-apfx-mark=vamp] [data-apfx-coin]")).to_have_count(2)
    page.locator("[data-source=wallet]").click()
    for side in ("buy", "sell"):
        page.locator("#" + side).click()
        for effect in page.locator("#animation option").evaluate_all("opts => opts.map(o => o.value)"):
            page.locator("#animation").select_option(effect)
            expect(layer).to_have_attribute("data-effect", effect)
            expect(layer).to_have_attribute("data-side", side)
    expect(page.locator("#demo-kols .match")).to_have_text("Already in Personal")
    expect(page.locator("#demo-personal .match")).to_have_count(0)
    for folder in page.locator("button.folder").all():
        contents = page.locator("#" + folder.get_attribute("aria-controls"))
        for _ in range(2):
            was_open = contents.is_visible()
            folder.click()
            expect(folder).to_have_attribute("aria-expanded", str(not was_open).lower())
            assert contents.is_visible() != was_open
    print("PASS preview, examples, nine effects on both sides and wallet folders")

    page.emulate_media(reduced_motion="reduce")
    page.locator("#buy").click()
    page.locator("#animation").select_option("echo")
    expect(layer).to_have_attribute("data-effect", "echo")
    expect(layer).to_have_attribute("data-still", "")
    page.locator(".token").first.click()
    for width, height in [(390, 650), (320, 530)]:
        page.set_viewport_size({"width": width, "height": height})
        visible_menus()
        button.evaluate("node => node.scrollIntoView({block:'center'})")
        expect(current).not_to_be_in_viewport()
        replay("buy", "echo")
        expect(button).to_have_text("Play buy alert")
        expect(layer).to_have_attribute("data-still", "")
        expect(page.locator("#feed-status")).to_have_text("Paused")
    assert not errors, errors
    expected_assets = {"glass.mp3", "bass.mp3", "whoosh.mp3", "bell.mp3", "its-over.mp3", "mc-hit.mp3"}
    expected_assets.update(f"{effect}-{side}.webp" for effect in ("spill", "scatter") for side in ("buy", "sell"))
    assert not expected_assets - assets, expected_assets - assets
    print("PASS off-screen replay, reduced motion, paused feed and same-origin assets")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    targets = parser.add_mutually_exclusive_group()
    targets.add_argument("--url", help="Run against a server. Defaults to offline local files with HTTP semantics.")
    targets.add_argument("--file", action="store_true", help="Open index.html directly with file://")
    parser.add_argument("--browser", help="Optional path to a Chromium browser")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=args.browser,
                                     args=["--mute-audio", "--disable-background-networking"])
        try:
            page = browser.new_page(reduced_motion="no-preference", offline=not args.url, service_workers="block")
            if not args.url and not args.file:
                page.route("**/*", serve_offline)
            check(page, (ROOT / "index.html").as_uri() if args.file else args.url or LOCAL_URL)
        finally:
            browser.close()
