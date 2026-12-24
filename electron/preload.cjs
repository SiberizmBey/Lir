const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getApiBaseUrl: () => ipcRenderer.sendSync('api:getBaseUrlSync'),

  // Authoritative userData store & audio asset persistence
  getStoreSnapshotSync: () => ipcRenderer.sendSync('store:getSnapshotSync'),
  setStoreItemSync: (key, value) => ipcRenderer.sendSync('store:setItemSync', key, value),
  setStoreItem: (key, value) => ipcRenderer.invoke('store:setItem', key, value),
  removeStoreItem: (key) => ipcRenderer.invoke('store:removeItem', key),
  saveAudioAsset: (assetId, dataUrl) => ipcRenderer.invoke('assets:saveAudio', assetId, dataUrl),
  readAudioAsset: (assetId) => ipcRenderer.invoke('assets:readAudio', assetId),
  deleteAudioAsset: (assetId) => ipcRenderer.invoke('assets:deleteAudio', assetId),

  // File dialog
  openFileDialog: () => ipcRenderer.invoke('dialog:openSoundFile'),
  
  // Global shortcuts
  registerHotkeys: (hotkeys) => ipcRenderer.invoke('shortcuts:registerAll', hotkeys),
  unregisterAllHotkeys: () => ipcRenderer.invoke('shortcuts:unregisterAll'),
  onTriggerHotkey: (callback) => {
    const subscription = (_event, key) => callback(key);
    ipcRenderer.on('hotkey:triggered', subscription);
    return () => ipcRenderer.removeListener('hotkey:triggered', subscription);
  },
  getInstalledApps: () => ipcRenderer.invoke('apps:listInstalled'),
  setHotkeyFilterConfig: (config) => ipcRenderer.invoke('shortcuts:setFilterConfig', config),
  onHotkeyFilterStatus: (callback) => {
    const subscription = (_event, status) => callback(status);
    ipcRenderer.on('shortcuts:filterStatus', subscription);
    return () => ipcRenderer.removeListener('shortcuts:filterStatus', subscription);
  },

  // Auto keys (Soundpad-style automatic key presses while a sound plays)
  setAutoKeysConfig: (config) => ipcRenderer.invoke('autokeys:setConfig', config),

  // Window controls
  minimizeWindow: () => ipcRenderer.send('window:minimize'),
  maximizeWindow: () => ipcRenderer.send('window:maximize'),
  closeWindow: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),

  // System info
  getPlatform: () => process.platform,
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  getStartupStatus: () => ipcRenderer.invoke('startup:getStatus'),
  setStartupMode: (mode) => ipcRenderer.invoke('startup:setMode', mode),
  setTrayVisible: (visible) => ipcRenderer.invoke('startup:setTrayVisible', visible),
  setCloseBehavior: (behavior) => ipcRenderer.invoke('startup:setCloseBehavior', behavior),
  onAudioEngineCommand: (callback) => {
    const subscription = (_event, command) => callback(command);
    ipcRenderer.on('audio-engine:command', subscription);
    return () => ipcRenderer.removeListener('audio-engine:command', subscription);
  },
  onMainWindowVisibility: (callback) => {
    const subscription = (_event, visible) => callback(Boolean(visible));
    ipcRenderer.on('audio-engine:main-window-visibility', subscription);
    return () => ipcRenderer.removeListener('audio-engine:main-window-visibility', subscription);
  },
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  openUpdateRelease: (url) => ipcRenderer.send('updates:openRelease', url),
  
  // Open external links (VB-Audio cable download, github, etc.)
  openExternal: (url) => ipcRenderer.send('shell:openExternal', url),

  // Floating subtitle overlay
  setSubtitleOverlayVisible: (visible) => ipcRenderer.invoke('subtitle-overlay:setVisible', visible),
  setSubtitleOverlaySettings: (settings) => ipcRenderer.invoke('subtitle-overlay:setSettings', settings),
  updateSubtitleOverlay: (translation) => ipcRenderer.send('subtitle-overlay:update', translation),
  onSubtitleOverlayUpdate: (callback) => {
    const subscription = (_event, translation) => callback(translation);
    ipcRenderer.on('subtitle-overlay:update', subscription);
    return () => ipcRenderer.removeListener('subtitle-overlay:update', subscription);
  },
  onSubtitleOverlaySettings: (callback) => {
    const subscription = (_event, settings) => callback(settings);
    ipcRenderer.on('subtitle-overlay:settings', subscription);
    return () => ipcRenderer.removeListener('subtitle-overlay:settings', subscription);
  },
  onSubtitleOverlayVisibilityChange: (callback) => {
    const subscription = (_event, visible) => callback(visible);
    ipcRenderer.on('subtitle-overlay:visibility', subscription);
    return () => ipcRenderer.removeListener('subtitle-overlay:visibility', subscription);
  },

  // Discord Rich Presence (RPC)
  updateDiscordActivity: (activity) => ipcRenderer.invoke('discord:setActivity', activity),
  getDiscordRPCStatus: () => ipcRenderer.invoke('discord:getStatus'),
  setDiscordRPCEnabled: (enabled) => ipcRenderer.invoke('discord:setEnabled', enabled),
  reconnectDiscordRPC: () => ipcRenderer.invoke('discord:reconnect'),
  onDiscordStatusChange: (callback) => {
    const subscription = (_event, status) => callback(status);
    ipcRenderer.on('discord:status', subscription);
    return () => ipcRenderer.removeListener('discord:status', subscription);
  }
});
