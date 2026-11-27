const ARTICLE = 'article[data-testid="tweet"]';
const CELL = '[data-testid="cellInnerDiv"]';
const TEXT = '[data-testid="tweetText"]';

let settings = { active: true, rules: [], showMarker: false, includeQuote: true };
const revealed = new Set();
let marked = new Map();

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

function judge(article) {
  if (article.getAttribute("tabindex") === "-1") return null;
  const context = { thread: article.getAttribute("data-xwf-thread") === "1" };
  for (const el of article.querySelectorAll(TEXT)) {
    if (!settings.includeQuote && isQuoted(el, article)) continue;
    const rule = xwfMatch(textOf(el), settings.rules, context);
    if (rule) return rule;
  }
  return null;
}

function scan() {
  scheduled = false;
  const next = new Map();
  const hiddenIds = new Map();
  if (settings.active) {
    for (const article of document.querySelectorAll(ARTICLE)) {
      const cell = article.closest(CELL);
      if (!cell || next.has(cell)) continue;
      const id = statusIdOf(article);
      if (id && revealed.has(id)) continue;
      const parent = article.getAttribute("data-xwf-self-parent");
      let info = null;
      if (parent && hiddenIds.has(parent) && article.getAttribute("tabindex") !== "-1") {
        info = { rule: hiddenIds.get(parent), id, continuation: true };
      } else {
        const rule = judge(article);
        if (rule) info = { rule, id, continuation: false };
      }
      if (!info) continue;
      if (id) hiddenIds.set(id, info.rule);
      next.set(cell, info);
    }
  }
  for (const cell of marked.keys()) {
    if (!next.has(cell)) unmark(cell);
  }
  for (const [cell, info] of next) mark(cell, info);
  marked = next;
}

function labelOf({ rule, continuation }) {
  const what = `「${rule.pattern}」（${XWF_MODES[rule.mode]}${rule.threadOnly ? "・連投の起点" : ""}）`;
  return continuation
    ? `連投の続き（起点を${what}で非表示） — クリックで表示`
    : `${what}で非表示 — クリックで表示`;
}

function mark(cell, info) {
  if (settings.showMarker) {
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
  attributeFilter: ["data-xwf-tid", "data-xwf-thread", "data-xwf-self-parent"],
});

const DEFAULTS = { active: true, rules: [], showMarker: false, includeQuote: true };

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
