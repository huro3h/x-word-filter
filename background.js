function iconSet(suffix) {
  return Object.fromEntries([16, 32, 48, 128].map((s) => [s, chrome.runtime.getURL(`icons/icon${s}${suffix}.png`)]));
}

const ICON_ON = iconSet("");
const ICON_OFF = iconSet("-off");

function showState(active) {
  chrome.action.setIcon({ path: active ? ICON_ON : ICON_OFF });
  chrome.action.setTitle({ title: active ? "X Word Filter（有効）" : "X Word Filter（無効）" });
}

async function refreshActionIcon() {
  const { active } = await chrome.storage.sync.get({ active: true });
  showState(active);
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-active") return;
  const { active } = await chrome.storage.sync.get({ active: true });
  await chrome.storage.sync.set({ active: !active });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.active) showState(changes.active.newValue ?? true);
});

refreshActionIcon();
