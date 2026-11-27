const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { launchBackground } = require("./background-browser.js");

const EXT = path.resolve(__dirname, "..");
const FIXTURE = fs.readFileSync(path.join(__dirname, "fixture.html"), "utf8");

const state = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-testid="cellInnerDiv"]')].map((c) => [
        c.id,
        c.hasAttribute("data-xwf-hidden") ? "hidden" : c.hasAttribute("data-xwf-collapsed") ? "collapsed" : "shown",
      ]),
    ),
  );

const settle = (page) => page.waitForTimeout(300);

(async () => {
  const b = await launchBackground(chromium, { extension: EXT });
  try {
    await b.context.route("https://x.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: FIXTURE }),
    );
    const page = await b.openPage("about:blank", { width: 900, height: 900 });
    await page.goto("https://x.com/home");
    const popup = await b.openPage(`chrome-extension://${await findExtId(b)}/popup.html`);
    const set = (o) => popup.evaluate((o) => chrome.storage.sync.set(o), o);

    await set({
      rules: [
        { id: "1", pattern: "【PR】", mode: "prefix", enabled: true },
        { id: "2", pattern: "#ad", mode: "suffix", enabled: true },
        { id: "3", pattern: "ネタバレ", mode: "contains", enabled: true },
        { id: "4", pattern: "↓", mode: "suffix", threadOnly: true, enabled: true },
        { id: "5", pattern: "(続き|詳細|詳しく).{0,8}(リプ|コメント)", mode: "regex", enabled: true },
      ],
    });
    await settle(page);
    assert.deepEqual(await state(page), {
      prefix: "hidden",
      prefixMiddle: "shown",
      suffix: "hidden",
      contains: "hidden",
      quote: "hidden",
      focal: "shown",
      plain: "shown",
      threadRoot: "hidden",
      threadCont: "hidden",
      standaloneArrow: "shown",
      regex: "hidden",
    });

    await set({ includeQuote: false });
    await settle(page);
    assert.equal((await state(page)).quote, "shown");

    await set({ showMarker: true });
    await settle(page);
    assert.equal((await state(page)).contains, "collapsed");
    await page.click("#contains");
    await settle(page);
    assert.equal((await state(page)).contains, "shown");

    await page.evaluate(() => {
      const tpl = document.getElementById("plain").cloneNode(true);
      tpl.id = "added";
      tpl.querySelector('[data-testid="tweetText"]').textContent = "【PR】あとから";
      tpl.querySelector("a").href = "/someone/status/999";
      document.getElementById("timeline").append(tpl);
    });
    await settle(page);
    assert.equal((await state(page)).added, "collapsed");

    await set({ active: false });
    await settle(page);
    assert.ok(Object.values(await state(page)).every((s) => s === "shown"));

    console.log("e2e: ok");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

async function findExtId(b) {
  const page = await b.openPage("chrome://extensions/");
  const id = await page.evaluate(async () => {
    const list = await chrome.management.getAll();
    return list.find((e) => e.name === "X Word Filter")?.id;
  });
  await page.close();
  return id;
}
