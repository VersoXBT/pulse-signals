"""Verify the public demo with Playwright, using fictional data and no extension."""

import argparse
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


def check(page, url):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.on("request", lambda r: errors.append(r.url)
            if r.method != "GET" or urlparse(r.url).netloc != urlparse(url).netloc else None)
    page.goto(url)
    page.set_default_timeout(12000)
    button = page.locator("#play")
    layer = page.locator("#rows [data-apfx-overlay]")
    current = page.locator(".token[aria-pressed=true]")
    expect(page.locator("a.credit")).to_have_count(2)
    for link in page.locator("a.credit").all():
        expect(link).to_have_attribute("href", "https://x.com/0xVerso")
        expect(link).to_have_text("Vibed by @0xVerso")

    if page.locator("#feed-status").inner_text() != "Paused":
        page.locator("#pause").click()
    expect(layer).to_have_attribute("data-effect", "echo")

    def replay(side, effect):
        name = layer.locator(".apfx-name").text_content()
        ticker = current.locator(".pair b").text_content()
        button.click()
        expect(button).to_have_attribute("data-state", side)
        expect(button).to_contain_text(ticker)
        expect(layer).to_have_count(1)
        expect(layer).to_have_attribute("data-side", side)
        expect(layer).to_have_attribute("data-effect", effect)
        expect(layer.locator(".apfx-name")).not_to_have_text(name)
        expect(current).to_be_in_viewport(ratio=0.98)
        assert layer.locator(".apfx-chip").evaluate(
            "chip => chip.getAnimations().some(a => a.playState === 'running')"
        )
        if layer.locator("canvas.apfx-art").count():
            page.wait_for_function("""() => {
              const c = document.querySelector("canvas.apfx-art");
              return c && c.getContext("2d").getImageData(0,0,c.width,c.height).data.some(x => x);
            }""")

    replay("buy", "echo")
    replay("buy", "echo")
    page.locator("#animation").select_option("singularity")
    expect(layer).to_have_attribute("data-effect", "singularity", timeout=15000)
    replay("buy", "singularity")
    page.locator("#sell").click()
    expect(layer).to_have_attribute("data-effect", "bear", timeout=15000)
    replay("sell", "bear")
    expect(button).to_have_text("Play sell alert")
    expect(layer).to_have_attribute("data-still", "")
    print("PASS repeat clicks, changing sides during playback, Black hole and Bear slam")

    page.emulate_media(reduced_motion="reduce")
    page.locator("#buy").click()
    page.locator("#animation").select_option("echo")
    expect(layer).to_have_attribute("data-effect", "echo")
    expect(layer).to_have_attribute("data-still", "")
    page.locator(".token").first.click()
    for width, height in [(390, 650), (320, 530)]:
        page.set_viewport_size({"width": width, "height": height})
        button.evaluate("node => node.scrollIntoView({block:'center'})")
        expect(current).not_to_be_in_viewport()
        replay("buy", "echo")
        expect(button).to_have_text("Play buy alert")
        expect(layer).to_have_attribute("data-still", "")
        expect(page.locator("#feed-status")).to_have_text("Paused")
    assert not errors, errors
    print("PASS off-screen replay, reduced motion, paused feed and same-origin assets")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000/")
    parser.add_argument("--browser", help="Optional path to a Chromium browser")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=args.browser)
        try:
            check(browser.new_page(reduced_motion="no-preference"), args.url)
        finally:
            browser.close()
