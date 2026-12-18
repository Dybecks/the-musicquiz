import type { SpotifyTrack } from './personalDeck';

/** A track as Spotify's public embed page describes it, plus whether it can be played where the page was loaded. */
export type EmbedTrack = SpotifyTrack & { id: string; playable: boolean };

interface EmbedEntity {
  type?: string;
  id?: string;
  title?: string;
  name?: string;
  artists?: { name?: string }[];
  releaseDate?: { isoString?: string } | null;
  isPlayable?: boolean;
}

/**
 * Reads a track from the HTML of https://open.spotify.com/embed/track/<id>.
 * That page is public and not part of the Web API, so it costs no quota, and
 * it carries the title, the artists and the release date (the album's) in
 * its __NEXT_DATA__ script. Returns null when the page doesn't look like that
 * (Spotify may change it), so the caller can fall back to a search.
 */
export function trackFromEmbed(html: string): EmbedTrack | null {
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) return null;
  let entity: EmbedEntity | undefined;
  try {
    entity = (JSON.parse(json) as { props?: { pageProps?: { state?: { data?: { entity?: EmbedEntity } } } } }).props?.pageProps?.state?.data?.entity;
  } catch {
    return null;
  }
  const title = entity?.title ?? entity?.name;
  if (!entity || entity.type !== 'track' || !entity.id || !title || !entity.artists?.length) return null;
  return {
    id: entity.id,
    name: title,
    artists: entity.artists.map((a) => ({ id: '', name: a.name ?? '' })),
    // The page doesn't name the album, so a reissue is only told apart by its date.
    album: { name: '', release_date: entity.releaseDate?.isoString?.slice(0, 10) ?? '' },
    playable: entity.isPlayable !== false,
  };
}
