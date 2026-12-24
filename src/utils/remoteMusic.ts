import { spotifyService } from './spotifyService';
import { searchYouTubeTracks } from './youtubeService';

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

export type RemoteMusicStatus = 'idle' | 'searching' | 'ready' | 'adding' | 'error';

export interface RemoteMusicState {
  requestId: string;
  provider: RemoteMusicProvider;
  query: string;
  status: RemoteMusicStatus;
  error: string;
  results: RemoteMusicResult[];
  addedTitle: string;
  updatedAt: number;
}

const MAX_RESULTS = 10;

export function createEmptyRemoteMusicState(): RemoteMusicState {
  return {
    requestId: '',
    provider: 'spotify',
    query: '',
    status: 'idle',
    error: '',
    results: [],
    addedTitle: '',
    updatedAt: Date.now(),
  };
}

export function normalizeRemoteMusicProvider(value: unknown): RemoteMusicProvider {
  return value === 'youtube' ? 'youtube' : 'spotify';
}

/**
 * Searches Spotify or YouTube with the account that is already signed in on
 * this desktop app. The phone only sends a query and receives plain results.
 */
export async function searchRemoteMusic(
  provider: RemoteMusicProvider,
  rawQuery: string,
): Promise<RemoteMusicResult[]> {
  const query = rawQuery.trim().slice(0, 120);
  if (!query) return [];

  if (provider === 'spotify') {
    let tracks;
    try {
      tracks = await spotifyService.searchTracks(query);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Spotify araması başarısız oldu.';
      throw new Error(message);
    }
    return tracks
      .filter((track) => track && track.id && track.name)
      .slice(0, MAX_RESULTS)
      .map((track) => ({
        key: `sp:${track.id}`,
        provider: 'spotify' as const,
        id: track.id,
        videoId: '',
        title: track.name,
        subtitle: (track.artists || []).map((artist) => artist.name).join(', '),
        thumbnailUrl: track.album?.images?.[0]?.url || '',
        durationSec: Math.round((track.duration_ms || 0) / 1000),
      }));
  }

  const videos = await searchYouTubeTracks(query, MAX_RESULTS);
  return videos.slice(0, MAX_RESULTS).map((video) => ({
    key: `yt:${video.videoId}`,
    provider: 'youtube' as const,
    id: video.videoId,
    videoId: video.videoId,
    title: video.title,
    subtitle: video.channelTitle,
    thumbnailUrl: video.thumbnailUrl,
    durationSec: video.durationSec,
  }));
}

export function describeRemoteMusicError(
  provider: RemoteMusicProvider,
  err: unknown,
): string {
  const message = err instanceof Error ? err.message : '';
  if (message) return message;
  return provider === 'spotify'
    ? 'Spotify araması başarısız oldu.'
    : 'YouTube araması başarısız oldu.';
}
