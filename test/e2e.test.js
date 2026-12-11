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
    let st;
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
      foreign: "shown",
      foreignQuote: "shown",
      neutralLang: "shown",
      gifOnly: "shown",
      gifReply: "shown",
      gifText: "shown",
      space: "shown",
      quoteSpace: "shown",
      blue: "shown",
      gold: "shown",
      blueFollowed: "shown",
      replyOther: "shown",
      replyToMe: "shown",
      replyFromMe: "shown",
      replyFocal: "shown",
      manyMedia: "shown",
      fewMedia: "shown",
      quoteManyMedia: "shown",
      longRoot: "shown",
      longCont: "shown",
      urlRoot: "shown",
      urlCont: "shown",
      noteRoot: "shown",
      noteCont: "shown",
      longSolo: "shown",
    });

    await set({ hideLongThread: true, longThreadMin: 130 });
    await settle(page);
    st = await state(page);
    assert.deepEqual(
      [st.longRoot, st.longCont, st.urlRoot, st.urlCont, st.noteRoot, st.noteCont, st.longSolo, st.threadRoot, st.plain],
      ["hidden", "hidden", "hidden", "hidden", "shown", "shown", "shown", "hidden", "shown"],
    );
    await set({ longThreadMin: 136 });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.longRoot, st.urlRoot], ["shown", "shown"]);
    await set({ hideLongThread: false, longThreadMin: 130 });
    await settle(page);

    await set({ hideBlueOnForYou: true });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.blue, st.gold, st.blueFollowed, st.plain, st.foreign], ["hidden", "shown", "shown", "shown", "shown"]);
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "false");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "true");
    });
    await settle(page);
    assert.equal((await state(page)).blue, "shown");
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "true");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "false");
    });
    await settle(page);
    await page.evaluate(() => history.pushState(null, "", "/someone/status/10"));
    await page.evaluate(() => document.body.append(document.createElement("i")));
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.blue, st.foreign], ["hidden", "shown"]);
    await page.evaluate(() => history.pushState(null, "", "/home"));
    await page.evaluate(() => document.body.append(document.createElement("i")));
    await settle(page);
    await set({ hideBlueOnForYou: false });
    await settle(page);
    assert.equal((await state(page)).blue, "shown");

    const maskedTexts = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("[data-xwf-masked]")].map((el) => [
          el.closest('[data-testid="cellInnerDiv"]').id,
          el.getAttribute("data-xwf-masked"),
          Boolean(el.closest('div[role="link"]')),
        ]),
      );
    assert.deepEqual(await maskedTexts(), []);
    await set({ maskReplyText: true });
    await settle(page);
    assert.deepEqual(await maskedTexts(), [["replyOther", "[@example_user へのリプライです]", false]]);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#replyOther [data-xwf-masked] span")).display), "none");
    st = await state(page);
    assert.deepEqual([st.replyOther, st.threadRoot, st.threadCont, st.plain], ["shown", "hidden", "hidden", "shown"]);
    await page.click("#replyOther [data-xwf-masked]");
    await settle(page);
    assert.deepEqual(await maskedTexts(), []);
    await set({ maskReplyText: false });
    await settle(page);

    await set({ hideGifOnly: true });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.gifOnly, st.gifReply, st.gifText, st.plain], ["hidden", "hidden", "shown", "shown"]);
    await page.evaluate(() => history.pushState(null, "", "/someone/status/9"));
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "false");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "true");
    });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.gifOnly, st.gifReply], ["hidden", "hidden"]);
    await page.evaluate(() => history.pushState(null, "", "/home"));
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "true");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "false");
    });
    await settle(page);
    await set({ hideGifOnly: false });
    await settle(page);

    await set({ hideSpace: true });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.space, st.quoteSpace, st.plain], ["hidden", "hidden", "shown"]);
    await set({ includeQuote: false });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.space, st.quoteSpace], ["hidden", "shown"]);
    await set({ includeQuote: true, showMarker: true, markerForYou: true });
    await settle(page);
    assert.deepEqual(
      await page.evaluate(() => ["space", "quoteSpace"].map((id) => document.getElementById(id).getAttribute("data-xwf-label"))),
      ["スペースで非表示 — クリックで表示", "引用元がスペースで非表示 — クリックで表示"],
    );
    await set({ hideSpace: false, showMarker: false, markerForYou: false });
    await settle(page);

    await set({ hideManyMedia: true, mediaLimit: 5 });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.manyMedia, st.fewMedia, st.quoteManyMedia], ["hidden", "shown", "hidden"]);
    await set({ mediaLimit: 10 });
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.manyMedia, st.quoteManyMedia], ["hidden", "shown"]);
    await set({ mediaLimit: 2 });
    await settle(page);
    assert.equal((await state(page)).fewMedia, "hidden");
    await set({ hideManyMedia: false });
    await settle(page);

    await set({ hideForeignOnForYou: true });
    await settle(page);
    assert.equal((await state(page)).foreign, "hidden");
    assert.equal((await state(page)).foreignQuote, "hidden");
    assert.equal((await state(page)).neutralLang, "shown");
    await set({ includeQuote: false });
    await settle(page);
    assert.equal((await state(page)).foreignQuote, "shown");
    await set({ includeQuote: true });
    await settle(page);
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "false");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "true");
    });
    await settle(page);
    assert.equal((await state(page)).foreign, "shown");
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "true");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "false");
    });
    await settle(page);
    assert.equal((await state(page)).foreign, "hidden");

    const go = (url) => page.evaluate((url) => history.pushState(null, "", url), url);
    const nudge = () => page.evaluate(() => document.body.append(document.createElement("i")));
    await go("/someone/status/6");
    await nudge();
    await settle(page);
    st = await state(page);
    assert.deepEqual([st.foreign, st.foreignQuote, st.neutralLang, st.focal], ["hidden", "hidden", "shown", "shown"]);
    await page.evaluate(() => document.getElementById("focal").before(document.getElementById("foreign")));
    await settle(page);
    assert.equal((await state(page)).foreign, "shown");
    await page.evaluate(() => document.getElementById("focal").after(document.getElementById("foreign")));
    await go("/someone/status/7");
    await nudge();
    await settle(page);
    assert.equal((await state(page)).foreign, "hidden");
    await go("/home");
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "false");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "true");
    });
    await settle(page);
    await go("/someone/status/8");
    await nudge();
    await settle(page);
    assert.equal((await state(page)).foreign, "shown");
    await go("/home");
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "true");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "false");
    });
    await settle(page);
    assert.equal((await state(page)).foreign, "hidden");

    await set({ includeQuote: false });
    await settle(page);
    assert.equal((await state(page)).quote, "shown");

    assert.deepEqual(
      await popup.evaluate(() => chrome.storage.sync.get(["markerForYou", "markerFollowing", "markerList"])),
      { markerForYou: false, markerFollowing: false, markerList: false },
    );
    await set({ showMarker: true, markerForYou: true, markerFollowing: true, markerList: true });
    await settle(page);
    assert.equal((await state(page)).contains, "collapsed");
    await set({ markerForYou: false });
    await settle(page);
    assert.equal((await state(page)).contains, "hidden");
    await page.evaluate(() => {
      document.getElementById("tabForYou").setAttribute("aria-selected", "false");
      document.getElementById("tabFollowing").setAttribute("aria-selected", "true");
    });
    await settle(page);
    assert.equal((await state(page)).contains, "collapsed");
    await set({ markerFollowing: false });
    await settle(page);
    assert.equal((await state(page)).contains, "hidden");
    await page.evaluate(() => document.getElementById("tabList").setAttribute("aria-selected", "true"));
    await page.evaluate(() => document.getElementById("tabFollowing").setAttribute("aria-selected", "false"));
    await settle(page);
    assert.equal((await state(page)).contains, "collapsed");
    await set({ markerList: false });
    await settle(page);
    assert.equal((await state(page)).contains, "hidden");
    await page.evaluate(() => document.getElementById("tabList").setAttribute("aria-selected", "false"));
    await page.evaluate(() => document.getElementById("tabForYou").setAttribute("aria-selected", "true"));
    await go("/i/lists/123");
    await nudge();
    await settle(page);
    assert.equal((await state(page)).contains, "hidden");
    await set({ markerList: true });
    await settle(page);
    assert.equal((await state(page)).contains, "collapsed");
    await set({ markerList: false });
    await go("/search");
    await nudge();
    await settle(page);
    assert.equal((await state(page)).contains, "collapsed");
    await set({ showMarker: false });
    await settle(page);
    assert.equal((await state(page)).contains, "hidden");
    await go("/home");
    await set({ markerForYou: true, showMarker: true });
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

    const tab = await b.openPage("about:blank");
    await tab.addInitScript(() => {
      window.showDirectoryPicker = () => navigator.storage.getDirectory();
    });
    await tab.goto(`chrome-extension://${await findExtId(b)}/options.html`);
    await tab.waitForFunction(() => document.getElementById("export-name").value !== "");
    await tab.fill("#export-name", "my-backup");
    await tab.click("#export");
    await tab.waitForFunction(() => /にエクスポートしました/.test(document.getElementById("message").textContent));
    assert.match(await tab.textContent("#export-dir"), /^(?!（)/);
    const exported = await tab.evaluate(async () => {
      const dir = await navigator.storage.getDirectory();
      return JSON.parse(await (await (await dir.getFileHandle("my-backup.json")).getFile()).text());
    });
    assert.equal(exported.app, "x-word-filter");
    const current = await tab.evaluate(() => chrome.storage.sync.get(null));
    assert.equal(exported.settings.rules.length, 5);
    assert.equal(exported.settings.active, false);
    for (const key of Object.keys(current)) assert.deepEqual(exported.settings[key], current[key], key);
    assert.equal(await tab.inputValue("#export-name"), "my-backup.json");

    const backup = {
      app: "x-word-filter",
      version: "1.2.0",
      settings: {
        rules: [
          { id: "a", pattern: "架空の語", mode: "contains", enabled: true },
          { id: "b", pattern: "かくうのご", mode: "bogus", enabled: true },
          { id: "c", pattern: "架空の語", mode: "contains", enabled: false },
        ],
        active: true,
        mediaLimit: 99,
        showMarker: "yes",
      },
    };
    await tab.setInputFiles("#import-file", {
      name: "in.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await tab.waitForFunction(() => /インポートしました/.test(document.getElementById("message").textContent));
    const imported = await tab.evaluate(() => chrome.storage.sync.get(null));
    assert.deepEqual(imported.rules, [{ id: "a", pattern: "架空の語", mode: "contains", threadOnly: false, enabled: true }]);
    assert.equal(imported.active, true);
    assert.equal(imported.mediaLimit, 20);
    assert.ok(!("showMarker" in imported) && !("longThreadMin" in imported));
    assert.equal(await tab.inputValue("#export-name"), "my-backup.json");

    await tab.setInputFiles("#import-file", {
      name: "other.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ app: "other", settings: {} })),
    });
    await tab.waitForFunction(() => document.getElementById("message").classList.contains("error"));
    assert.equal((await tab.evaluate(() => chrome.storage.sync.get("rules"))).rules.length, 1);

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
