# Music playback, Spotify and YouTube

Step 1 of setup decides how the music plays:

| Step 1 choice | What you get |
| --- | --- |
| Log in with Spotify (Premium) | Full songs via the [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk). The browser tab becomes a Spotify device. It needs the browser's copy protection (Widevine): in a browser without it, such as Zen, or when no song gets going, the game switches to the hidden player by itself and says why. |
| Log in with Spotify (Free) | The hidden player below, for any song. |
| Play without login | A covered-up [Spotify Embed](https://developer.spotify.com/documentation/embeds) player. Uses the songs that have a known Spotify id. Full songs if the browser is signed in to Spotify, otherwise 30-second previews. |
| Play from YouTube | A covered-up [YouTube player](https://developers.google.com/youtube/iframe_api_reference) playing full songs. No Spotify and no login needed. Ready-made lists and **By genre** use the songs with a saved video (`"youtube"` in `songs.json`, see [Finding music videos](song-catalogue.md#finding-music-videos)), so they ask YouTube's API nothing and need no key. A video that was removed or is blocked here is skipped by itself. A YouTube playlist needs a key, see "YouTube playlists" below. |

The last page of setup and the game itself (also on the TV screen) can switch between Spotify, YouTube's
sound and music videos with **Sound from**, see "The TV screen" in the README.

## YouTube playlists

The host pastes a link to a public or unlisted YouTube playlist (up to 500 videos):

1. **Reading the playlist** uses the [YouTube Data API](https://developers.google.com/youtube/v3)
   with an API key: one request per 50 videos, out of the key's free 10,000 a day. The site's
   own key is set with the build variable `VITE_YOUTUBE_API_KEY` (the repository variable
   `YOUTUBE_API_KEY` in the deploy workflow). A host can also type their own key in setup;
   it is kept in that browser only. Create the key in Google Cloud, allow only the YouTube
   Data API v3, and limit it to the site's address (HTTP referrers), since everyone can see it.
2. **Artist and title** come from the video title ("Artist - Title (Official Video)"), or the
   channel name for YouTube's music uploads ("Artist - Topic"). See `src/youtube/titles.ts`.
3. **The year** comes from the game's own catalogue, otherwise the earliest release of the
   same recording by the same artist on [MusicBrainz](https://musicbrainz.org) (no key, about
   one request a second), otherwise Spotify if the host is logged in. See `src/youtube/years.ts`.
4. **The host checks the list**: songs without a year come first, every year and name can be
   changed, and songs can be left out. Songs without a year aren't played.

YouTube's developer policies don't allow covering its player, so the hidden player is a
known risk: if YouTube objects, the key can be turned off.

The music plays from the device the game is open on, so it goes wherever that device
sends its sound: its own speaker, headphones, Bluetooth or AirPlay. To play on a bigger
speaker (a Sonos, say), connect that device to it. The game has no speaker picker of its
own: Spotify won't let outside apps control many speakers (a grouped Sonos answers
"Restricted device"), so it was removed.

The page keeps one Spotify player for as long as it is open, also between games: a second
player on the same page says it is ready, but Spotify answers "Device not found" to it.

With the login, a song moved to another device in the Spotify app keeps playing there:
after the first song, play, pause and the next songs go to wherever Spotify plays, with no
device id. A speaker Spotify locks for apps can't be controlled that way; the game then
says to use the Spotify app, or to pick "The Music Quiz" there to play in the browser again.

While the song is hidden, the game reports it as **Mystery song** to the device's
lock screen, Control Center, car displays and AirPlay/Bluetooth receivers (such as the
Sonos app), and their play/pause buttons control the song. Spotify's players run in an
iframe and report the real title, and Chrome only takes media info from a frame that has
a player of its own, so the game also plays a silent, looping clip in the page while
the song is hidden (`src/spotify/nowPlaying.ts`). The clip starts with the **Play song**
tap, since Safari only allows sound started by a tap. If the browser stops the clip by
itself (for example when headphones are unplugged), the song is paused too, so the title
doesn't slip out. After the reveal the real title may show.

This works in Chrome, Edge and Firefox on computers and Android. On iPhone and iPad the
silent clip is left out, since Safari may pause the song for it, so the title may still
show there, also on a Sonos the iPhone AirPlays to. Safari on a Mac is untested.

Every song in the catalogue has a Spotify id, so the ready-made decks play without a
login.

## Songs from Spotify playlists

### Fetched a few songs at a time

Playlist lists aren't loaded all at once. **Use N playlists** reads pages of 50 songs, in
random order, into a pool of up to about 300 songs (for most playlists that is all of
them, at most six requests), then deals a dozen songs drawn uniformly at random from the
whole pool, and the game starts. Whenever only a few songs are left in the deck, the next
songs are drawn from the pool in the background; more pages are read only when the pool
runs low. So the songs are well shuffled across everything you chose, not played in
playlist order, and a page that was read once is not read again. Where to fetch the
next batch from is saved with the game, so a reload carries on. **Use my last list** starts
with the songs from last time and fetches new ones from where it left off.

### Reading the playlists

Opening the screen makes ONE request (`/me/playlists`) that lists up to 50 playlists with
name, cover and number of songs; **Show more** fetches the next 50 only when tapped. Tick
the playlists to use. Pages are read from all of them at random (bigger playlists have
more pages, so they come up more often). Songs that look like reissues (a compilation, an album
called "Remastered" or "Greatest Hits", or a title like "Song - Remastered 2011") need a
search for the original year; at most three are checked per batch (the rest wait in the
pool for a later one), and everything else is dated by its album. Year lookups are remembered in the browser.

If Spotify answers "too many requests" with a short pause (up to two minutes), the loading
screen counts down and carries on by itself.

Spotify also gives Development Mode apps a request quota, shared by all apps of the same
developer account and not shown in the dashboard. When it is used up, Spotify answers
`429` with `"reason": "QUOTA_EXCEEDED"` and a `Retry-After` that can be hours. The game
then stops asking until that time (remembered across reloads) and carries on without
Spotify: the music plays through the hidden player, and the setup screen says until
when. Nothing needs to be tapped.

The list is built in the browser and kept in its `localStorage` only; nothing is uploaded.
While the game's Spotify app is in development mode, Spotify only lets accounts log in
that are added as users of the app in the Spotify developer dashboard.

The code: `src/spotify/listening.ts` (requests and storing) and
`src/spotify/personalDeck.ts` (turning tracks into cards, tested in `personalDeck.test.ts`).

## Spotify setup (only for "Log in with Spotify")

The game ships with its own Spotify app (Client ID `a96f51d734d240cdbe07ab7ae00fd959` in
`src/spotify/auth.ts`). A Client ID is public; the PKCE login uses no secret. The app's
owner manages it in the [Spotify dashboard](https://developer.spotify.com/dashboard):
its Redirect URIs must include `https://dybecks.github.io/the-musicquiz/` (and the
`127.0.0.1` ones below for local development), and while it is in *Development mode*
every account that logs in must be listed under **User Management**.

To use a different Spotify app instead:

1. Create an app at <https://developer.spotify.com/dashboard>, choosing **Web API** and **Web Playback SDK**.
2. Add the redirect URIs you'll use, for example `http://127.0.0.1:5173/` (dev) and
   `http://127.0.0.1:4173/` (preview). Spotify does not accept `localhost`; use `127.0.0.1`.
   For the deployed game, add `https://dybecks.github.io/the-musicquiz/`.
3. Put its **Client ID** in `.env` as `VITE_SPOTIFY_CLIENT_ID`, or paste it under "Use your own Spotify app" on the setup screen.
4. While the app is in Spotify's *Development mode*, add the Spotify account(s)
   that will log in under **User Management** in the dashboard. This also applies to
   building a deck from your own music, which needs the same login.

The login uses the Authorization Code + PKCE flow, so there is no backend and no client secret.
A login lasts six months from when it was made; after that Spotify asks the person to log in
again. If Spotify can't renew a login for another reason (no connection, trouble at Spotify),
the login is kept and tried again at the next request.
