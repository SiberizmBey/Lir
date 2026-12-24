// Built-in categories keep autocomplete; folders may add their own custom names.
export type SoundCategory =
  | 'Tümü'
  | 'Meme & Eğlence'
  | 'Oyun SFX'
  | 'Reaksiyon'
  | 'Anime & Dizi'
  | 'Müzik'
  | 'Özel'
  | (string & {});

export interface SoundFolder {
  id: string;
  name: string;
  categories: string[];
  createdAt: number;
}
export type ResolvedTheme = 'amoled' | 'dark' | 'light';
export type AppTheme = 'system' | ResolvedTheme;
export type UIStyle = 'gama' | 'win11' | 'win10';

export interface AppearanceSettings {
  backgroundImage: string | null;
  backgroundBlur: number;
  sidebarTransparency: number;
  cardTransparency: number;
  headerTransparency: number;
}

export interface SoundSegment {
  id: string;
  start: number; // start offset in seconds
  end: number;   // end offset in seconds
  dataUrl?: string;
  synthPreset?: string;
  sourceSoundId?: string;
  label?: string;
}

export interface SoundItem {
  id: string;
  title: string;
  hotkey: string; // e.g. 'F1', 'F2', 'NUMPAD 1', 'CTRL+1'
  duration: number; // in seconds
  category: SoundCategory;
  folderId?: string; // soundboard folder this sound belongs to
  volume: number; // 0 to 1
  isFavorite: boolean;
  loop: boolean;
  playMode: 'overlap' | 'restart' | 'stop';
  audioBuffer?: AudioBuffer;
  dataUrl?: string; // base64 or object URL or generated identifier
  synthPreset?: string; // name of synthesizer preset if generated
  trimStart?: number; // non-destructive trim start offset in seconds
  trimEnd?: number; // non-destructive trim end offset in seconds
  sourceSoundId?: string; // original sound reference if sliced in Lir Maker
  segments?: SoundSegment[]; // non-destructive multi-segment splice timeline
  addedAt: number;
}

export type VoicePresetId =
  | 'natural'
  | 'studio'
  | 'anime'
  | 'reporter'
  | 'radio'
  | 'phone'
  | 'megaphone'
  | 'robot'
  | 'cave'
  | 'demon';

export interface VoiceChangerConfig {
  enabled: boolean;
  preset: VoicePresetId;
  pitchSemitones: number;
  highpassHz: number;
  lowpassHz: number;
  bassBoostDb: number;
  clarityBoostDb: number;
  distortionAmount: number;
  ringModHz: number;
  ringModMix: number;
  echoDelayMs: number;
  echoFeedback: number;
  echoMix: number;
  reverbMix: number;
  wetMix: number;
  selfMonitor: boolean;
  presetHotkeys?: Partial<Record<VoicePresetId, string>>;
  toggleHotkey?: string;
}

export type HotkeyTarget =
  | { kind: 'sound'; id: string; title: string; hotkey: string }
  | { kind: 'voice-preset'; presetId: VoicePresetId; title: string; hotkey: string }
  | { kind: 'voice-toggle'; title: string; hotkey: string };

export interface SavedRecording {
  id: string;
  title: string;
  hotkey: string;
  duration: number;
  createdAt: number;
  dataUrl: string;
  effectName?: string;
  addedToSoundboard?: boolean;
}

export interface AudioRoutingConfig {
  masterVolume: number; // 0..1.5 — stream / virtual cable level
  monitorVolume: number; // 0..1.5 — headphone monitoring level, independent from master
  primaryDeviceLabel: string;
  primaryDeviceId: string;
  secondaryDeviceLabel: string;
  secondaryDeviceId: string;
  dualOutputEnabled: boolean; // Hear sound yourself + stream to virtual cable
  micPassThrough: boolean;
  micDeviceId: string;
  micDeviceLabel: string;
  micVolume: number;
  muteMicOnPlay?: boolean; // Mute/duck microphone while sound effect plays to eliminate acoustic echo
  playbackMode: 'overlap' | 'cutoff'; // Play multiple sounds together or stop previous
  stopAllHotkey: string;
  discordRpcEnabled: boolean;
}

export interface DiscordActivity {
  details?: string;
  state?: string;
  startTimestamp?: number | Date;
  endTimestamp?: number | Date;
  largeImageKey?: string;
  largeImageText?: string;
  smallImageKey?: string;
  smallImageText?: string;
  instance?: boolean;
  buttons?: Array<{ label: string; url: string }>;
}

export interface DiscordStatus {
  connected: boolean;
  clientId: string;
  username?: string;
  error?: string;
}

export interface SubtitleOverlaySettings {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

export interface AppPauseRule {
  id: string;
  name: string;
  processName: string;
  titleMatch?: string;
  enabled: boolean;
  addedAt: number;
}

export interface HotkeyFilterConfig {
  enabled: boolean;
  manuallyPaused: boolean;
  pauseInTextInputs: boolean;
  allowedApps: AppPauseRule[];
  pausedApps?: AppPauseRule[];
}

export type AutoKeyPressMode = 'hold' | 'tap';
export type AutoKeyCondition = 'always' | 'fullscreen' | 'app-foreground';

export interface AutoKeyRule {
  id: string;
  name: string;
  triggerHotkey: string; // the key you press to run the macro, e.g. 'F1'
  hotkey: string; // key(s) Lir sends, e.g. 'V' or 'CTRL+M'
  enabled: boolean;
  mode: AutoKeyPressMode; // hold: held while the trigger is held / tap: one press-release
  onlyByHotkey: boolean; // legacy field kept for stored rules
  condition: AutoKeyCondition;
  apps: string[]; // process names used by the 'app-foreground' condition
  addedAt: number;
}

export interface AutoKeysConfig {
  enabled: boolean;
  rules: AutoKeyRule[];
}

export interface AutoKeyApplyResult {
  supported: boolean;
  pressed: string[];
  skipped?: 'disabled' | 'unsupported' | 'no-match' | 'invalid-key';
}

export interface InstalledAppInfo {
  name: string;
  processName: string;
  path?: string;
  source: 'running' | 'installed' | 'catalog';
  windowTitle?: string;
}

export interface HotkeyFilterStatus {
  paused: boolean;
  reason?: 'manual' | 'app' | 'modal' | 'input' | 'allowlist';
  activeProcess?: string;
  activeTitle?: string;
  matchedRuleName?: string;
}

export interface PlaybackTrackInfo {
  soundId: string;
  startedAt: number;
  duration: number;
  loop: boolean;
}

export interface RemoteControlSettings {
  enabled: boolean;
  deviceName: string;
  requirePin: boolean;
  pin: string;
}

export interface RemoteConnectedClient {
  id: string;
  name: string;
  ip: string;
  connectedAt: number;
}

export interface RemoteHostStatus {
  enabled: boolean;
  deviceId: string;
  deviceName: string;
  port: number;
  lanIps: string[];
  wsPath: string;
  mdnsService: string;
  udpDiscoveryPort: number;
  requirePin: boolean;
  pin: string;
  connectedClients: RemoteConnectedClient[];
  hostConnected: boolean;
}

export interface RelayBridgeConfig {
  enabled: boolean;
  relayUrl: string;
  roomCode: string;
  hostSecret: string;
  deviceName: string;
  requirePin: boolean;
  pin: string;
}

export type RelayBridgeConnectionState = 'disabled' | 'connecting' | 'connected' | 'error';

export interface ElectronAPI {
  isElectron: boolean;
  getApiBaseUrl?: () => string;
  getStoreSnapshotSync?: () => Record<string, string>;
  setStoreItemSync?: (key: string, value: string) => boolean;
  setStoreItem?: (key: string, value: string) => Promise<boolean>;
  removeStoreItem?: (key: string) => Promise<boolean>;
  saveAudioAsset?: (assetId: string, dataUrl: string) => Promise<boolean>;
  readAudioAsset?: (assetId: string) => Promise<string | null>;
  deleteAudioAsset?: (assetId: string) => Promise<boolean>;
  openFileDialog: () => Promise<Array<{
    path: string;
    name: string;
    format: string;
    fileUrl: string;
    size: number;
  }> | null>;
  registerHotkeys: (hotkeys: Array<{ hotkey: string; id: string }>) => Promise<{
    success: boolean;
    registeredCount: number;
    failedKeys?: string[];
  }>;
  unregisterAllHotkeys: () => Promise<boolean>;
  onTriggerHotkey: (callback: (key: string) => void) => () => void;
  getInstalledApps?: () => Promise<InstalledAppInfo[]>;
  setHotkeyFilterConfig?: (config: HotkeyFilterConfig) => Promise<boolean>;
  setAutoKeysConfig?: (config: AutoKeysConfig) => Promise<boolean>;
  onHotkeyFilterStatus?: (callback: (status: HotkeyFilterStatus) => void) => () => void;
  minimizeWindow: () => void;
  maximizeWindow: () => void;
  closeWindow: () => void;
  isMaximized: () => Promise<boolean>;
  getPlatform: () => string;
  getAppVersion: () => Promise<string>;
  getStartupStatus?: () => Promise<{ startupMode: 'motor' | 'normal' | 'background' | 'none'; trayVisible: boolean; closeBehavior: 'continue' | 'quit' }>;
  setStartupMode?: (mode: 'motor' | 'normal' | 'background' | 'none') => Promise<boolean>;
  setTrayVisible?: (visible: boolean) => Promise<boolean>;
  setCloseBehavior?: (behavior: 'continue' | 'quit') => Promise<boolean>;
  onAudioEngineCommand?: (callback: (command: 'start' | 'stop') => void) => () => void;
  onMainWindowVisibility?: (callback: (visible: boolean) => void) => () => void;
  openExternal: (url: string) => void;
  setSubtitleOverlayVisible: (visible: boolean) => Promise<boolean>;
  setSubtitleOverlaySettings: (settings: SubtitleOverlaySettings) => Promise<boolean>;
  updateSubtitleOverlay: (translation: string) => void;
  onSubtitleOverlayUpdate: (callback: (translation: string) => void) => () => void;
  onSubtitleOverlaySettings: (callback: (settings: SubtitleOverlaySettings) => void) => () => void;
  onSubtitleOverlayVisibilityChange: (callback: (visible: boolean) => void) => () => void;
  // Discord Rich Presence
  updateDiscordActivity?: (activity: DiscordActivity) => Promise<boolean>;
  getDiscordRPCStatus?: () => Promise<DiscordStatus>;
  setDiscordRPCEnabled?: (enabled: boolean) => Promise<DiscordStatus>;
  reconnectDiscordRPC?: () => Promise<boolean>;
  onDiscordStatusChange?: (callback: (status: DiscordStatus) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export type RoomPermissionKey =
  | 'addSound'
  | 'editSound'
  | 'deleteSound'
  | 'editRoomName'
  | 'viewMembers';

export type RoomPermissions = Record<RoomPermissionKey, boolean>;

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  friendCode: string;
}

export interface FriendCodeLookup {
  code: string;
  uid: string;
  displayName: string;
  photoURL: string;
}

export interface FriendEntry {
  uid: string;
  displayName: string;
  photoURL: string;
  friendCode: string;
  addedAtMs: number;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  fromPhoto: string;
  fromFriendCode: string;
  toName: string;
  toPhoto: string;
  toFriendCode: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAtMs: number;
}

export type RoomVisibility = 'friends' | 'invite';

export interface RoomRole {
  id: string;
  name: string;
  permissions: RoomPermissions;
}

export interface RoomSummaryForFeed {
  roomId: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  inviteCode: string;
  soundCount: number;
  updatedAtMs: number;
}

export interface JoinedRoomRef {
  roomId: string;
  roomName: string;
  ownerId: string;
  ownerName: string;
  joinedAtMs: number;
}

export interface RoomChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderPhoto: string;
  text: string;
  createdAtMs: number;
}

export interface Room {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  description: string;
  visibility: RoomVisibility;
  inviteCode: string;
  defaultPermissions: RoomPermissions;
  roles: RoomRole[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RoomMember {
  uid: string;
  ownerId: string;
  displayName: string;
  photoURL: string;
  roleIds: string[];
  userPermissions: RoomPermissions;
  effectivePermissions: RoomPermissions;
  joinCode: string;
  joinedAtMs: number;
  updatedAtMs: number;
}

export interface RoomDirectoryEntry {
  uid: string;
  displayName: string;
  photoURL: string;
  roleIds: string[];
  effectivePermissions: RoomPermissions;
  joinedAtMs: number;
}

export interface RoomSoundEntry {
  id: string;
  title: string;
  category: string;
  duration: number;
  addedByUid: string;
  addedByName: string;
  synthPreset?: string;
  remoteUrl?: string;
  mimeType?: string;
  hasAsset: boolean;
  trimStart?: number;
  trimEnd?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

