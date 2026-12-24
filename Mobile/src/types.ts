export type ThemePreference = 'system' | 'amoled' | 'dark' | 'light';
export type RemoteLanguage = 'tr' | 'en';
export type ActiveTab = 'sounds' | 'voice' | 'routing' | 'connection';
export type ConnectionMode = 'relay' | 'direct';
export type RemoteTransport = 'webrtc' | 'ws' | 'direct';

export interface RemoteDiscoveryInfo {
  protocol: string;
  deviceId: string;
  deviceName: string;
  port: number;
  lanIps: string[];
  wsPath: string;
  mdnsService?: string;
  udpDiscoveryPort?: number;
  enabled: boolean;
  authRequired: boolean;
  soundCount: number;
  activePlayingCount: number;
  voiceChangerEnabled: boolean;
  hostConnected: boolean;
}

export interface DiscoveredHost extends RemoteDiscoveryInfo {
  baseUrl: string;
  latencyMs: number;
}

export interface RelayRoomInfo {
  exists: boolean;
  transport: 'webrtc' | 'ws';
  roomCode: string;
  deviceId: string;
  deviceName: string;
  requirePin: boolean;
  hostConnected: boolean;
  soundCount: number;
  activePlayingCount: number;
}

export interface BridgeCapabilities {
  webrtcAvailable: boolean;
  webrtcStorage: 'redis' | 'memory' | null;
  wsRelayAvailable: boolean;
}

export interface SavedHostConnection {
  mode: ConnectionMode;
  transport?: RemoteTransport;
  deviceId: string;
  deviceName: string;
  baseUrl: string;
  roomCode?: string;
  token: string;
  lastConnectedAt: number;
}

export interface RemoteSoundSummary {
  id: string;
  title: string;
  category: string;
  hotkey: string;
  duration: number;
  volume: number;
  isFavorite: boolean;
  loop: boolean;
  addedAt: number;
}

export interface RemotePlaybackTrack {
  soundId: string;
  startedAt: number;
  duration: number;
  loop: boolean;
}

export interface RemoteVoicePresetInfo {
  id: string;
  name: string;
  badge: string;
}

export type RemoteMusicProvider = 'spotify' | 'youtube';

export interface RemoteMusicResult {
  key: string;
  provider: RemoteMusicProvider;
  id: string;
  videoId: string;
  title: string;
  subtitle: string;
  thumbnailUrl: string;
  durationSec: number;
}

export interface RemoteMusicState {
  requestId: string;
  provider: RemoteMusicProvider;
  query: string;
  status: 'idle' | 'searching' | 'ready' | 'adding' | 'error';
  error: string;
  results: RemoteMusicResult[];
  addedTitle: string;
  updatedAt: number;
}

export interface RemoteStateSnapshot {
  music?: RemoteMusicState;
  roomCode?: string;
  deviceId?: string;
  deviceName?: string;
  hostConnected?: boolean;
  sounds: RemoteSoundSummary[];
  activePlaying: RemotePlaybackTrack[];
  routing: {
    masterVolume: number;
    playbackMode: 'overlap' | 'cutoff';
    primaryDeviceLabel: string;
    dualOutputEnabled: boolean;
  };
  voiceChanger: {
    enabled: boolean;
    preset: string;
    presets: RemoteVoicePresetInfo[];
  };
  updatedAt: number;
}

export interface PairResponse {
  token: string;
  roomCode?: string;
  deviceId: string;
  deviceName: string;
  wsPath: string;
  port?: number;
  hostConnected?: boolean;
}
