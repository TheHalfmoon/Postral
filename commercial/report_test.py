"""Optional UI test using preinstalled Playwright and Edge. No dependency downloads."""
import json
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

from report import DOC, ROOT, NAMES

matrix = json.loads((DOC / "matrix.json").read_bytes())
assert all(item["id"] in NAMES for key in ("rows", "gates", "journeys") for item in matrix[key])
for row in matrix["rows"]:
    for path in row["source"] + row["evidence"]:
        target = (ROOT / path).resolve()
        assert target.is_relative_to(ROOT) and target.exists(), path
url = (DOC / "dashboard.html").as_uri()


def exercise(browser, width, height):
    page = browser.new_page(viewport={"width": width, "height": height}, offline=True)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("request", lambda req: errors.append(req.url) if req.url.startswith("http") else None)
    page.set_default_timeout(5000)
    page.goto(url)
    for href in page.locator("a").evaluate_all("links => links.map(el=>el.getAttribute('href'))"):
        assert (DOC / unquote(urlsplit(href).path)).resolve().exists(), href
    for lang, direction in (("en", "ltr"), ("ar", "rtl")):
        if lang == "ar":
            page.locator("#locale").click()
        assert page.locator("html").get_attribute("dir") == direction
        assert page.locator("html").get_attribute("lang") == lang
        for key in ("PR-REL-3415","CP-16-01","DOC-71de4ba9aff4"):
            page.locator("#both").fill(key.lower())
            assert page.locator("#matches article").count()==1
            assert key in page.locator("#matches article").inner_text()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("#both").clear()
        for section in ("gates", "journeys", "rows"):
            button = page.locator("#group-" + section)
            button.click()
            assert button.get_attribute("aria-pressed") == "true"
            assert page.locator("details").count() == len(matrix[section])
            expected = matrix[section][0]
            expected_title = NAMES[expected["id"]] if lang == "ar" else expected.get("name", expected.get("capability"))
            assert page.locator("summary bdi").first.inner_text() == expected_title
            page.locator("summary").first.focus()
            page.keyboard.press("Enter")
            page.locator("details[open] dl").wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, lang, section)
            page.keyboard.press("/")
            assert page.locator("#find").evaluate("el=>document.activeElement===el")
            page.locator("#find").fill(expected["id"])
            assert page.locator("details").count() == 1
            page.keyboard.press("Escape")
            assert page.locator("details").count() == len(matrix[section])
            page.locator("#filter").select_option("BLOCKED_EXTERNAL")
            assert page.locator("details").count() == sum(
                item.get("status", item.get("readiness")) == "BLOCKED_EXTERNAL" for item in matrix[section])
            page.locator("#clear").click()
        page.locator("#order").select_option("CW02")
        assert page.locator("details").count() == sum(item["order"] == "CW02" for item in matrix["rows"])
        page.locator("#clear").click()
        page.locator("#find").fill("التحليلات")
        assert page.locator("details").count() > 0
        page.locator("#find").fill("cw02-no-match")
        assert page.locator("#empty").is_visible()
        page.goto(url + "#CJ01")
        page.locator("#CJ01[open] dl").wait_for()
        page.locator("#clear").click()
        assert page.locator("details").count() == len(matrix["journeys"])
        assert not errors, errors
        print(f"PASS {lang} {width}x{height} groups, layout, keyboard, filters, deep link, offline")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.getenv("POSTRAL_REPORT_BROWSER", "msedge"),
                                     headless=True, args=["--disable-background-networking"])
        try:
            for size in ((1366, 840), (375, 812), (320, 690)):
                exercise(browser, *size)
        finally:
            browser.close()
