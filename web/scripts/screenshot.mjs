/**
 * Take the hand-off screenshots of the built portal with Playwright (Chromium).
 *
 * Prerequisite: `npm run build && npm run preview` running on PREVIEW_URL. Chromium: CHROMIUM_PATH,
 * else the newest `chromium-<revision>/chrome-linux<arch>/chrome` under PLAYWRIGHT_BROWSERS_PATH
 * (default `/opt/pw-browsers`), else Playwright's own `executablePath()`; nothing is downloaded.
 * Map tiles are requested from the internet and may stay blank in an offline sandbox.
 *
 * Usage: `npm run screenshot` (from `web/`); writes to ../docs/wp_log/img/.
 */
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const PREVIEW_URL = process.env.PREVIEW_URL ?? 'http://localhost:4173/SIVIN_Mateostations/';
const BROWSERS_DIR = process.env.PLAYWRIGHT_BROWSERS_PATH ?? '/opt/pw-browsers';
const CHROMIUM_DIR_PATTERN = /^chromium-(\d+)$/;

/** The newest installed Chromium under BROWSERS_DIR, or null. */
function installedChromium() {
  if (!existsSync(BROWSERS_DIR)) {
    return null;
  }
  const revisions = readdirSync(BROWSERS_DIR)
    .map((name) => CHROMIUM_DIR_PATTERN.exec(name))
    .filter((match) => match !== null)
    .sort((a, b) => Number(b[1]) - Number(a[1]));
  for (const [name] of revisions) {
    for (const platform of readdirSync(join(BROWSERS_DIR, name)).filter((dir) => dir.startsWith('chrome-linux'))) {
      const executable = join(BROWSERS_DIR, name, platform, 'chrome');
      if (existsSync(executable)) {
        return executable;
      }
    }
  }
  return null;
}

const CHROMIUM_PATH = process.env.CHROMIUM_PATH ?? installedChromium() ?? chromium.executablePath();
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'wp_log', 'img');
const TILE_TIMEOUT_MS = 3000;

const SHOTS = [
  {
    file: 'WP-3.1-desktop.png',
    viewport: { width: 1440, height: 900 },
    hash: '#s=77678271,77799986&w=custom&from=2026-06-01&to=2026-06-07&lang=cs',
  },
  {
    file: 'WP-3.1-mobile.png',
    viewport: { width: 390, height: 844 },
    hash: '#s=77678271,77680921&w=30d&lang=cs',
    scrollToChart: true,
  },
];

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
  try {
    for (const shot of SHOTS) {
      const page = await browser.newPage({ viewport: shot.viewport, deviceScaleFactor: 1 });
      page.on('pageerror', (error) => console.error(`page error: ${error.message}`));
      await page.goto(`${PREVIEW_URL}${shot.hash}`);
      await page.waitForSelector('.uplot canvas');
      await page.waitForTimeout(TILE_TIMEOUT_MS);
      if (shot.scrollToChart) {
        await page.evaluate("document.querySelector('.chart').scrollIntoView({ block: 'end' })");
      }
      const scrollWidth = await page.evaluate('document.documentElement.scrollWidth');
      console.log(`${shot.file}: viewport ${shot.viewport.width}px, document scrollWidth ${scrollWidth}px`);
      await page.screenshot({ path: join(OUT_DIR, shot.file) });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

await main();
