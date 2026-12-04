/**
 * Turns a YouTube video title into a song's artist and title. Music videos
 * are usually called "Artist - Title (Official Video)"; YouTube's own music
 * uploads (channels named "Artist - Topic") are called just "Title".
 * No network calls here, so the rules are easy to test.
 */

// Words that mark a bracketed part as being about the upload, not the song:
// "(Official Music Video)", "[Lyrics]", "(HD Remaster)", "(Audio)".
const UPLOAD_WORDS =
  /\b(official|video|audio|lyrics?|lyric video|visuali[sz]er|music video|mv|hd|hq|4k|1080p|720p|remaster(ed)?|explicit|clean|clip|officiel|live|performance|full song|color(ed)? coded|with lyrics|letra|subtitulado|tradu[cç][aã]o|sub español|videoclip|official ?(hd)?)\b/i;

/** Dashes that separate the artist from the title: " - ", " – ", " — ", " -- ", " ~ ". */
const SEPARATOR = /\s+(?:-{1,2}|–|—|~)\s+/;

/** "Artist - Topic", "ArtistVEVO", "Artist Official" → "Artist". */
export function artistFromChannel(channel: string): string {
  return channel
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s+(official|music|official channel|officiel)$/i, '')
    // "BroilerMusic", "viceroymusic"
    .replace(/(?<=\w{3})(official)?music$/i, '')
    .trim();
}

/** Removes bracketed upload notes, trailing "| …" parts and hashtags. */
export function stripUploadNotes(text: string): string {
  let out = text
    // "Title | Official Video" or "Title // Lyrics": the part after the bar is about the upload.
    .replace(/\s*(\||\/\/|•)\s.*$/, '')
    .replace(/\s#\S+/g, '');
  // Repeat so nested or repeated notes go too: "(Official Video) [HD]".
  for (let i = 0; i < 3; i++) {
    out = out.replace(/\s*[([【]([^)\]】]*)[)\]】]/g, (whole, inner: string) => (UPLOAD_WORDS.test(inner) ? '' : whole));
  }
  return out
    .replace(/\s+(official\s+)?(music\s+)?(video|audio|lyrics?)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Drops "ft. Someone" from a title: the reveal shows the main song name. */
function withoutFeaturing(title: string): string {
  return title
    .replace(/\s*[([](feat\.?|ft\.?|featuring|with)\s[^)\]]*[)\]]/gi, '')
    .replace(/\s+(feat\.?|ft\.?|featuring)\s.+$/i, '')
    .trim();
}

const unquote = (s: string) => s.replace(/^["“”'‘’]+|["“”'‘’]+$/g, '').trim();

export interface ParsedVideo {
  title: string;
  artist: string;
}

/**
 * The artist and title of a music video, or null when the title can't be
 * read as a song (nothing left after removing the upload notes).
 */
export function parseVideoTitle(videoTitle: string, channel: string): ParsedVideo | null {
  const text = stripUploadNotes(videoTitle);
  let artist = '';
  let title = '';
  // Artist "Title"
  const quoted = text.match(/^(.+?)\s*[-–—:]?\s*["“](.+?)["”]\s*(.*)$/);
  const parts = text.split(SEPARATOR);
  if (parts.length >= 2) {
    artist = parts[0];
    title = parts.slice(1).join(' - ');
  } else if (quoted && !quoted[3]) {
    artist = quoted[1];
    title = quoted[2];
  } else {
    title = text;
    artist = artistFromChannel(channel);
  }
  title = withoutFeaturing(unquote(title));
  artist = unquote(artist);
  if (!title || !artist) return null;
  return { title, artist };
}
