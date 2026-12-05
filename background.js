chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-active") return;
  const { active } = await chrome.storage.sync.get({ active: true });
  await chrome.storage.sync.set({ active: !active });
});
