#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
export PLAYWRIGHT_BROWSERS_PATH="$project_dir/.setup/playwright-browsers"
"$project_dir/backend/.venv/bin/python" -m playwright install chromium --only-shell
"$project_dir/backend/.venv/bin/python" - <<'PY'
from playwright.sync_api import sync_playwright

with sync_playwright() as runtime:
    browser = runtime.chromium.launch(headless=True)
    try:
        page = browser.new_page()
        page.set_content('<h1>Discovery browser ready</h1>')
        assert page.locator('h1').inner_text() == 'Discovery browser ready'
        print('Discovery headless browser installed and verified.')
    finally:
        browser.close()
PY
