const TRASH_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;
const MODE_ORDER = ["prefix", "contains", "suffix", "regex"];

const form = document.getElementById("add");
const patternInput = document.getElementById("pattern");
const modeSelect = document.getElementById("mode");
const list = document.getElementById("list");
const threadOnlyInput = document.getElementById("thread-only");
const errorEl = document.getElementById("error");

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = !message;
}

function bindToggle(id, key, fallback, onChange) {
  const el = document.getElementById(id);
  chrome.storage.sync.get({ [key]: fallback }).then((o) => {
    el.checked = o[key];
    onChange?.(o[key]);
  });
  el.addEventListener("change", () => {
    chrome.storage.sync.set({ [key]: el.checked });
    onChange?.(el.checked);
  });
}

bindToggle("active", "active", true, (on) => document.body.classList.toggle("inactive", !on));
bindToggle("show-marker", "showMarker", false);

const MARKER_FEEDS = { "marker-for-you": "markerForYou", "marker-following": "markerFollowing", "marker-list": "markerList" };
chrome.storage.sync.get({ showMarker: false, markerForYou: null, markerFollowing: null, markerList: null }).then((o) => {
  const unset = Object.fromEntries(Object.values(MARKER_FEEDS).filter((k) => o[k] === null).map((k) => [k, o.showMarker]));
  if (Object.keys(unset).length) chrome.storage.sync.set(unset);
  for (const [id, key] of Object.entries(MARKER_FEEDS)) {
    const el = document.getElementById(id);
    el.checked = o[key] ?? o.showMarker;
    el.addEventListener("change", () => chrome.storage.sync.set({ [key]: el.checked }));
  }
});
bindToggle("include-quote", "includeQuote", true);
bindToggle("hide-foreign", "hideForeignOnForYou", false);
bindToggle("hide-many-media", "hideManyMedia", false);
bindToggle("hide-long-thread", "hideLongThread", false);
bindToggle("hide-gif-only", "hideGifOnly", false);
bindToggle("hide-space", "hideSpace", false);
bindToggle("hide-blue", "hideBlueOnForYou", false);
bindToggle("mask-reply-text", "maskReplyText", false);

const mediaLimitInput = document.getElementById("media-limit");
chrome.storage.sync.get({ mediaLimit: 5 }).then((o) => (mediaLimitInput.value = o.mediaLimit));
mediaLimitInput.addEventListener("change", () => {
  const n = Math.min(20, Math.max(1, Math.round(Number(mediaLimitInput.value)) || 5));
  mediaLimitInput.value = n;
  chrome.storage.sync.set({ mediaLimit: n });
});

const longThreadMinInput = document.getElementById("long-thread-min");
chrome.storage.sync.get({ longThreadMin: 130 }).then((o) => (longThreadMinInput.value = o.longThreadMin));
longThreadMinInput.addEventListener("change", () => {
  const n = Math.min(140, Math.max(1, Math.round(Number(longThreadMinInput.value)) || 130));
  longThreadMinInput.value = n;
  chrome.storage.sync.set({ longThreadMin: n });
});

chrome.storage.local.get({ lastMode: "contains" }).then((o) => (modeSelect.value = o.lastMode));
modeSelect.addEventListener("change", () => chrome.storage.local.set({ lastMode: modeSelect.value }));

const loadRules = async () => (await chrome.storage.sync.get({ rules: [] })).rules;

async function updateRules(fn) {
  await chrome.storage.sync.set({ rules: fn(await loadRules()) });
  render();
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function render() {
  const rules = await loadRules();
  list.replaceChildren();
  if (rules.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "まだ登録がありません";
    list.append(li);
    return;
  }

  for (const rule of rules) {
    const li = document.createElement("li");
    li.classList.toggle("off", !rule.enabled);
    const invalid = rule.mode === "regex" && !xwfRegex(rule.pattern);
    li.classList.toggle("invalid", invalid);

    const toggle = document.createElement("label");
    toggle.className = "switch small";
    toggle.title = rule.enabled ? "オン" : "オフ";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = rule.enabled;
    checkbox.setAttribute("aria-label", `「${rule.pattern}」を有効にする`);
    checkbox.addEventListener("change", () =>
      updateRules((rs) => rs.map((r) => (r.id === rule.id ? { ...r, enabled: checkbox.checked } : r))),
    );
    const slider = document.createElement("span");
    slider.className = "slider";
    toggle.append(checkbox, slider);

    const pattern = document.createElement("span");
    pattern.className = "pattern";
    pattern.textContent = rule.pattern;
    pattern.title = invalid ? "正規表現として正しくないため、判定に使っていません" : rule.pattern;

    const mode = document.createElement("button");
    mode.className = "mode";
    mode.textContent = XWF_MODES[rule.mode];
    mode.title = "クリックで一致方法を切り替え";
    mode.addEventListener("click", () => {
      const next = MODE_ORDER[(MODE_ORDER.indexOf(rule.mode) + 1) % MODE_ORDER.length];
      updateRules((rs) => rs.map((r) => (r.id === rule.id ? { ...r, mode: next } : r)));
    });

    const thread = document.createElement("button");
    thread.className = "mode thread";
    thread.classList.toggle("on", Boolean(rule.threadOnly));
    thread.textContent = "連投";
    thread.title = rule.threadOnly ? "連投の起点だけを対象にしています（クリックで解除）" : "クリックで連投の起点だけを対象にする";
    thread.addEventListener("click", () =>
      updateRules((rs) => rs.map((r) => (r.id === rule.id ? { ...r, threadOnly: !rule.threadOnly } : r))),
    );

    const remove = document.createElement("button");
    remove.className = "icon-btn remove";
    remove.title = "削除";
    remove.setAttribute("aria-label", `「${rule.pattern}」を削除`);
    remove.innerHTML = TRASH_ICON;
    remove.addEventListener("click", () => updateRules((rs) => rs.filter((r) => r.id !== rule.id)));

    li.append(toggle, pattern, mode, thread, remove);
    list.append(li);
  }
}

patternInput.addEventListener("input", () => showError(""));

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const pattern = patternInput.value.trim();
  const mode = modeSelect.value;
  const threadOnly = threadOnlyInput.checked;
  if (!pattern) return;
  if (mode === "regex" && !xwfRegex(pattern)) {
    showError("正規表現として正しくありません");
    return;
  }
  showError("");
  patternInput.value = "";
  const key = xwfNormalize(pattern);
  updateRules((rs) =>
    rs.some((r) => r.mode === mode && Boolean(r.threadOnly) === threadOnly && xwfNormalize(r.pattern) === key)
      ? rs
      : [...rs, { id: newId(), pattern, mode, threadOnly, enabled: true }],
  );
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if (changes.rules) render();
  if (changes.active) {
    document.getElementById("active").checked = changes.active.newValue;
    document.body.classList.toggle("inactive", !changes.active.newValue);
  }
});

chrome.commands.getAll().then((commands) => {
  const key = commands.find((c) => c.name === "toggle-active")?.shortcut;
  const el = document.getElementById("shortcut");
  el.textContent = key || "";
  el.hidden = !key;
});

render();

document.getElementById("version").textContent = "v" + chrome.runtime.getManifest().version;

document.getElementById("options").addEventListener("click", () => chrome.runtime.openOptionsPage());
