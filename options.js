(() => {
  const APP = "x-word-filter";
  const DB_NAME = "export-file";
  const STORE = "handles";
  const DIR_KEY = "exportDir";
  const NAME_KEY = "fileName";
  const BAD_FILE_NAME = "ファイル名に / \\ : は使えません。先頭を . にもできません";
  const SYNC_DEFAULTS = {
    rules: [],
    active: true,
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
  const MODES = ["prefix", "contains", "suffix", "regex"];
  const canPickFolder = typeof window.showDirectoryPicker === "function";
  const statusEl = document.getElementById("message");
  const dirLabel = document.getElementById("export-dir");
  document.getElementById("version").textContent = "v" + chrome.runtime.getManifest().version;
  const nameInput = document.getElementById("export-name");
  const changeButton = document.getElementById("change-export-dir");
  const importInput = document.getElementById("import-file");

  function showStatus(text, isError = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle("error", isError);
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function withStore(mode, fn) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  const load = (key) => withStore("readonly", (s) => s.get(key)).then((v) => v ?? null, () => null);
  const save = (key, value) => withStore("readwrite", (s) => s.put(value, key));

  function browserSlug() {
    const brands = (navigator.userAgentData?.brands ?? []).map((b) => b.brand);
    if (brands.includes("Brave") || navigator.brave) return "brave";
    if (brands.includes("Microsoft Edge")) return "edge";
    if (brands.includes("Google Chrome")) return "chrome";
    return "";
  }

  function defaultFileName() {
    const slug = browserSlug();
    return `${APP}${slug ? `-${slug}` : ""}.json`;
  }

  const loadFileName = async () => (await load(NAME_KEY)) ?? defaultFileName();

  function normalizeFileName(input) {
    const name = input.trim();
    if (!name || /[/\\:]/.test(name) || name.startsWith(".")) return null;
    return name.toLowerCase().endsWith(".json") ? name : `${name}.json`;
  }

  async function showTarget() {
    nameInput.value = await loadFileName();
    if (!canPickFolder) {
      dirLabel.textContent = "ダウンロードフォルダ（このブラウザはフォルダを選べません）";
      changeButton.hidden = true;
      return;
    }
    const dir = await load(DIR_KEY);
    dirLabel.textContent = dir ? dir.name : "（フォルダは初回に選びます）";
  }

  nameInput.addEventListener("input", async () => {
    const name = normalizeFileName(nameInput.value);
    if (!name) {
      showStatus(BAD_FILE_NAME, true);
      return;
    }
    showStatus("");
    await save(NAME_KEY, name);
  });
  nameInput.addEventListener("change", async () => {
    nameInput.value = normalizeFileName(nameInput.value) ?? (await loadFileName());
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) nameInput.blur();
  });

  async function backupText() {
    const settings = await chrome.storage.sync.get(SYNC_DEFAULTS);
    const backup = { app: APP, version: chrome.runtime.getManifest().version, settings };
    return { text: `${JSON.stringify(backup, null, 2)}\n`, count: settings.rules.length };
  }

  function download(text, name) {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  async function pickDir(current) {
    try {
      const dir = await window.showDirectoryPicker({
        id: DB_NAME,
        mode: "readwrite",
        ...(current ? { startIn: current } : {}),
      });
      await save(DIR_KEY, dir);
      return dir;
    } catch (e) {
      if (e?.name === "AbortError") return null;
      throw e;
    }
  }

  async function exportSettings({ chooseDir = false } = {}) {
    const name = normalizeFileName(nameInput.value);
    if (!name) {
      showStatus(BAD_FILE_NAME, true);
      return;
    }
    nameInput.value = name;
    await save(NAME_KEY, name);
    const { text, count } = await backupText();
    if (!canPickFolder) {
      download(text, name);
      showStatus(`エクスポートしました（キーワード${count}件）`);
      return;
    }
    let dir = chooseDir ? null : await load(DIR_KEY);
    if (dir && (await dir.queryPermission({ mode: "readwrite" })) !== "granted") {
      if ((await dir.requestPermission({ mode: "readwrite" })) !== "granted") dir = null;
    }
    if (!dir) {
      dir = await pickDir(await load(DIR_KEY));
      if (!dir) {
        showStatus("エクスポートをやめました");
        return;
      }
    }
    try {
      const file = await dir.getFileHandle(name, { create: true });
      const writable = await file.createWritable();
      await writable.write(text);
      await writable.close();
    } catch {
      showStatus("エクスポートできませんでした。「フォルダを変更」から書き出し先を選び直してください", true);
      return;
    }
    await showTarget();
    showStatus(`${dir.name}/${name} にエクスポートしました（キーワード${count}件）`);
  }

  function sanitize(settings) {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
    const next = {};
    for (const [key, fallback] of Object.entries(SYNC_DEFAULTS)) {
      if (key === "rules" || !Object.hasOwn(settings, key)) continue;
      if (typeof settings[key] === typeof fallback || (fallback === null && typeof settings[key] === "boolean")) {
        next[key] = settings[key];
      }
    }
    if (typeof next.mediaLimit === "number") {
      next.mediaLimit = Math.min(20, Math.max(1, Math.round(next.mediaLimit) || 5));
    }
    if (typeof next.longThreadMin === "number") {
      next.longThreadMin = Math.min(140, Math.max(1, Math.round(next.longThreadMin) || 130));
    }
    if (Object.hasOwn(settings, "rules")) {
      if (!Array.isArray(settings.rules)) return null;
      const seen = new Set();
      const rules = [];
      for (const r of settings.rules) {
        if (!r || typeof r.pattern !== "string" || !r.pattern.trim() || !MODES.includes(r.mode)) continue;
        const threadOnly = Boolean(r.threadOnly);
        const key = `${r.mode}\n${threadOnly}\n${xwfNormalize(r.pattern)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rules.push({
          id: typeof r.id === "string" && r.id ? r.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          pattern: r.pattern,
          mode: r.mode,
          threadOnly,
          enabled: r.enabled !== false,
        });
      }
      next.rules = rules;
    }
    return next;
  }

  importInput.addEventListener("change", async () => {
    const file = importInput.files[0];
    importInput.value = "";
    if (!file) return;
    let backup;
    try {
      backup = JSON.parse(await file.text());
    } catch {
      showStatus("JSON として読めないファイルです", true);
      return;
    }
    const next = backup?.app === APP ? sanitize(backup.settings) : null;
    if (!next) {
      showStatus("x-word-filter の設定ファイルではありません", true);
      return;
    }
    const missing = Object.keys(SYNC_DEFAULTS).filter((key) => !Object.hasOwn(next, key));
    try {
      await chrome.storage.sync.remove(missing);
      await chrome.storage.sync.set(next);
    } catch {
      showStatus("インポートできませんでした（同期ストレージの容量を超えた可能性があります）", true);
      return;
    }
    sessionStorage.setItem("xwf:import-done", String(next.rules?.length ?? 0));
    location.reload();
  });

  document.getElementById("export").addEventListener("click", () => {
    exportSettings().catch(() => showStatus("エクスポートできませんでした", true));
  });
  changeButton.addEventListener("click", () => {
    exportSettings({ chooseDir: true }).catch(() => showStatus("エクスポートできませんでした", true));
  });
  document.getElementById("import").addEventListener("click", () => importInput.click());

  showTarget();

  const imported = sessionStorage.getItem("xwf:import-done");
  if (imported !== null) {
    sessionStorage.removeItem("xwf:import-done");
    showStatus(`インポートしました（キーワード${imported}件。今までの設定は置き換えました）`);
  }
})();
