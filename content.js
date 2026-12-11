const ARTICLE = 'article[data-testid="tweet"]';
const CELL = '[data-testid="cellInnerDiv"]';
const TEXT = '[data-testid="tweetText"]';

const NEUTRAL_LANGS = new Set(["ja", "und", "zxx", "art", "qme", "qam", "qct", "qht", "qst"]);

const DEFAULTS = {
  active: true,
  rules: [],
  showMarker: false,
  includeQuote: true,
  hideForeignOnForYou: false,
  hideManyMedia: false,
  mediaLimit: 5,
  hideLongThread: false,
  longThreadMin: 130,
  hideGifOnly: false,
  hideSpace: false,
  hideBlueOnForYou: false,
  maskReplyText: false,
  markerForYou: null,
  markerFollowing: null,
  markerList: null,
};

const MARKER_KEYS = { forYou: "markerForYou", following: "markerFollowing", list: "markerList" };

let settings = { ...DEFAULTS };
const revealed = new Set();
let marked = new Map();
const revealedText = new Set();
let masked = new Map();
const forYouStatuses = new Set();
let lastPath = null;
let lastFromForYou = false;

function textOf(el) {
  let s = "";
  const walk = (node) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) s += child.nodeValue;
      else if (child.nodeName === "IMG") s += child.getAttribute("alt") || "";
      else if (child.nodeName === "BR") s += "\n";
      else if (child.nodeType === Node.ELEMENT_NODE) walk(child);
    }
  };
  walk(el);
  return s;
}

function statusIdOf(article) {
  const tid = article.getAttribute("data-xwf-tid");
  if (tid) return tid;
  const link = article.querySelector('a[href*="/status/"] time')?.closest("a");
  return link?.getAttribute("href")?.match(/\/status\/(\d+)/)?.[1] || null;
}

const isQuoted = (textEl, article) => {
  const card = textEl.closest('div[role="link"]');
  return Boolean(card && article.contains(card));
};

function isForYou() {
  if (location.pathname !== "/home") return false;
  const first = document.querySelector('[data-testid="primaryColumn"] [role="tablist"] [role="tab"]');
  return first?.getAttribute("aria-selected") === "true";
}

function feedOf() {
  if (/^\/i\/lists\/\d+/.test(location.pathname)) return "list";
  if (location.pathname !== "/home") return null;
  const tabs = [...document.querySelectorAll('[data-testid="primaryColumn"] [role="tablist"] [role="tab"]')];
  const i = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
  return i === 0 ? "forYou" : i === 1 ? "following" : i > 1 ? "list" : null;
}

function markerOn() {
  const key = MARKER_KEYS[feedOf()];
  return Boolean(key ? settings[key] ?? settings.showMarker : settings.showMarker);
}

const statusIdOfPath = (path) => path.match(/\/status\/(\d+)/)?.[1] || null;

function fromForYou() {
  const path = location.pathname;
  const id = statusIdOfPath(path);
  if (path !== lastPath) {
    if (id && lastFromForYou) forYouStatuses.add(id);
    lastPath = path;
  }
  lastFromForYou = isForYou() || Boolean(id && forYouStatuses.has(id));
  return lastFromForYou;
}

function forYouTarget(article, onForYou, onReplies) {
  if (onForYou) return true;
  if (!onReplies) return false;
  return Boolean(onReplies.compareDocumentPosition(article) & Node.DOCUMENT_POSITION_FOLLOWING);
}

function judge(article, forYou) {
  if (article.getAttribute("tabindex") === "-1") return null;
  if (forYou && settings.hideBlueOnForYou && article.getAttribute("data-xwf-blue") === "1") return { blue: true };
  if (forYou && settings.hideForeignOnForYou) {
    const lang = article.getAttribute("data-xwf-lang");
    if (lang && !NEUTRAL_LANGS.has(lang)) return { lang };
    const quoteLang = settings.includeQuote && article.getAttribute("data-xwf-quote-lang");
    if (quoteLang && !NEUTRAL_LANGS.has(quoteLang)) return { lang: quoteLang, quote: true };
  }
  if (settings.hideManyMedia) {
    const limit = Math.max(1, Number(settings.mediaLimit) || DEFAULTS.mediaLimit);
    const media = Number(article.getAttribute("data-xwf-media")) || 0;
    if (media >= limit) return { media };
    const quoteMedia = settings.includeQuote ? Number(article.getAttribute("data-xwf-quote-media")) || 0 : 0;
    if (quoteMedia >= limit) return { media: quoteMedia, quote: true };
  }
  if (settings.hideGifOnly && article.getAttribute("data-xwf-gif-only") === "1") return { gifOnly: true };
  if (settings.hideSpace) {
    if (article.getAttribute("data-xwf-space") === "1") return { space: true };
    if (settings.includeQuote && article.getAttribute("data-xwf-quote-space") === "1") return { space: true, quote: true };
  }
  const thread = article.getAttribute("data-xwf-thread") === "1";
  if (settings.hideLongThread && thread) {
    const min = Math.max(1, Number(settings.longThreadMin) || DEFAULTS.longThreadMin);
    const len = Number(article.getAttribute("data-xwf-len")) || 0;
    if (len >= min * 2) return { longThread: len };
  }
  const context = { thread };
  for (const el of article.querySelectorAll(TEXT)) {
    if (!settings.includeQuote && isQuoted(el, article)) continue;
    const rule = xwfMatch(textOf(el), settings.rules, context);
    if (rule) return { rule };
  }
  return null;
}

function currentUser() {
  const avatar = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"] [data-testid^="UserAvatar-Container-"]');
  if (avatar) return avatar.getAttribute("data-testid").slice("UserAvatar-Container-".length).toLowerCase();
  const profile = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]');
  return profile ? profile.getAttribute("href").slice(1).toLowerCase() : null;
}

function replyTextOf(article) {
  if (article.getAttribute("tabindex") === "-1") return null;
  for (const el of article.querySelectorAll(TEXT)) {
    if (!isQuoted(el, article)) return el;
  }
  return null;
}

function scan() {
  scheduled = false;
  const next = new Map();
  const nextMasked = new Map();
  const hiddenIds = new Map();
  const inForYou = fromForYou();
  const onForYou = inForYou && location.pathname === "/home";
  const onReplies = inForYou && !onForYou ? document.querySelector(`${ARTICLE}[tabindex="-1"]`) : null;
  const me = settings.maskReplyText ? currentUser() : null;
  if (settings.active) {
    for (const article of document.querySelectorAll(ARTICLE)) {
      const cell = article.closest(CELL);
      if (!cell || next.has(cell)) continue;
      const id = statusIdOf(article);
      if (id && revealed.has(id)) continue;
      const parent = article.getAttribute("data-xwf-self-parent");
      let info = null;
      if (parent && hiddenIds.has(parent) && article.getAttribute("tabindex") !== "-1") {
        info = { reason: hiddenIds.get(parent), id, continuation: true };
      } else {
        const reason = judge(article, forYouTarget(article, onForYou, onReplies));
        if (reason) info = { reason, id, continuation: false };
      }
      if (info) {
        if (id) hiddenIds.set(id, info.reason);
        next.set(cell, info);
        continue;
      }
      const replyTo = settings.maskReplyText && article.getAttribute("data-xwf-reply-to");
      if (!replyTo || (id && revealedText.has(id))) continue;
      if (me && [replyTo, article.getAttribute("data-xwf-author")].some((h) => h?.toLowerCase() === me)) continue;
      const textEl = replyTextOf(article);
      if (textEl) nextMasked.set(textEl, { replyTo, id });
    }
  }
  for (const cell of marked.keys()) {
    if (!next.has(cell)) unmark(cell);
  }
  const showMarker = markerOn();
  for (const [cell, info] of next) mark(cell, info, showMarker);
  marked = next;
  for (const el of masked.keys()) {
    if (!nextMasked.has(el)) unmask(el);
  }
  for (const [el, { replyTo, id }] of nextMasked) {
    const label = `[@${replyTo} へのリプライです]`;
    if (el.getAttribute("data-xwf-masked") !== label) el.setAttribute("data-xwf-masked", label);
    if (id) el.setAttribute("data-xwf-id", id);
    else el.removeAttribute("data-xwf-id");
  }
  masked = nextMasked;
}

function unmask(el) {
  el.removeAttribute("data-xwf-masked");
  el.removeAttribute("data-xwf-id");
}

function labelOf({ reason, continuation }) {
  const { rule, lang, media, longThread, gifOnly, space, blue, quote } = reason;
  const what = blue
    ? "青バッジのアカウント"
    : gifOnly
    ? "GIFだけの投稿"
    : space
    ? `${quote ? "引用元が" : ""}スペース`
    : longThread
    ? `長文の連投（全角${Math.floor(longThread / 2)}字相当）`
    : lang
    ? `${quote ? "引用元が" : ""}日本語以外（${lang}）`
    : media
    ? `${quote ? "引用元の" : ""}添付${media}枚`
    : `「${rule.pattern}」（${XWF_MODES[rule.mode]}${rule.threadOnly ? "・連投の起点" : ""}）`;
  return continuation
    ? `連投の続き（起点を${what}で非表示） — クリックで表示`
    : `${what}で非表示 — クリックで表示`;
}

function mark(cell, info, showMarker) {
  if (showMarker) {
    cell.removeAttribute("data-xwf-hidden");
    cell.setAttribute("data-xwf-collapsed", "");
    cell.setAttribute("data-xwf-label", labelOf(info));
    if (info.id) cell.setAttribute("data-xwf-id", info.id);
    else cell.removeAttribute("data-xwf-id");
  } else {
    unmark(cell);
    cell.setAttribute("data-xwf-hidden", "");
  }
}

function unmark(cell) {
  for (const a of ["data-xwf-hidden", "data-xwf-collapsed", "data-xwf-label", "data-xwf-id"]) {
    cell.removeAttribute(a);
  }
}

let scheduled = false;
function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(scan);
}

document.addEventListener(
  "click",
  (e) => {
    const text = e.target instanceof Element && e.target.closest("[data-xwf-masked]");
    if (text) {
      e.preventDefault();
      e.stopPropagation();
      const id = text.getAttribute("data-xwf-id");
      if (id) revealedText.add(id);
      unmask(text);
      masked.delete(text);
      return;
    }
    const cell = e.target instanceof Element && e.target.closest("[data-xwf-collapsed]");
    if (!cell) return;
    e.preventDefault();
    e.stopPropagation();
    const id = cell.getAttribute("data-xwf-id");
    if (id) revealed.add(id);
    unmark(cell);
    marked.delete(cell);
  },
  true,
);

new MutationObserver(schedule).observe(document.documentElement, {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["data-xwf-tid", "data-xwf-thread", "data-xwf-self-parent", "data-xwf-lang", "data-xwf-quote-lang", "data-xwf-media", "data-xwf-quote-media", "data-xwf-len", "data-xwf-gif-only", "data-xwf-space", "data-xwf-quote-space", "data-xwf-blue", "data-xwf-reply-to", "data-xwf-author", "aria-selected"],
});

chrome.storage.sync.get(DEFAULTS).then((s) => {
  settings = s;
  schedule();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  for (const key of Object.keys(DEFAULTS)) {
    if (changes[key]) settings[key] = changes[key].newValue ?? DEFAULTS[key];
  }
  schedule();
});
