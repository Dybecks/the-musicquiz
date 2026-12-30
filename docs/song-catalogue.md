# The song catalogue

Every song the game knows (5,924 in December 2026) is one row in `src/data/catalog/songs.json`:

```json
{"id":"5kI61e8YOAxhQO7UBKQ0CW","title":"Waterloo","artist":"ABBA","year":1974,"genres":["pop","swedishpop"]}
```

- `id`: the Spotify track id, so the song plays in the hidden player without a login or
  a request;
- `title`, `artist`, and `year`: the original release year (single or album, whichever
  came first), not a remaster's;
- `genres`: the **By genre** genres it belongs to (`src/data/searchGenres.ts`);
- `from`: for soundtracks, the film, show, game or musical.

The ready-made decks are lists of Spotify ids from the catalogue, in
`src/data/catalog/decks.json`. **By genre** picks from the whole catalogue
(`src/data/catalog.ts`). Tests check that every row is valid, that no song is in twice,
and that every deck song is in the catalogue with an id.

Every song in the catalogue has a Spotify id (a test checks this). To add songs, put them
in `scripts/candidates.json` (`{"title", "artist", "year", "genres"}`, no id), and add one
to a deck by id once it is in the catalogue. `scripts/spotify-precompute.ts` looks the
candidates up and moves each one it finds into the catalogue, trying the free sources first:

1. Wikidata's Spotify ids (checked with Spotify's public oEmbed);
2. [ListenBrainz](https://labs.api.listenbrainz.org/spotify-id-from-metadata), which knows
   Spotify's track ids for a title and artist. Each id is read on Spotify's public embed
   page (title, artists, release date), and the same rules as a search pick the release
   closest to the song's year;
3. only then Spotify's search, at most two searches each.

Steps 1 and 2 cost no Spotify API requests, so the quota goes to the songs they can't place. Songs Spotify doesn't have are dropped, never guessed. `src/data/catalog/REVIEW.md` lists them, songs not looked up
yet, years that differ from Spotify's, and how many songs each genre has per decade.

The same script sets each song's genres from the tags people gave that recording on
MusicBrainz (no key needed) and, if `LASTFM_API_KEY=…` is in `.env.local`, Last.fm. The
tags are mapped to the 16 genres in `src/data/genreTags.ts`; this costs no Spotify
requests, and `MAX_REQUESTS=0 npm run spotify-data` does only this part. Tags only
add genres, never take a hand-set one away, and only a genre with at least two votes
counts. Film, TV, game and stage songs keep their hand-set genres, and a song whose
genres you change by hand in `songs.json` is left alone from then on. What the sources said is kept in
`scripts/genre-progress.json`, so each song is only asked about once.

It is a local script. Put your Spotify app's values in `.env.local` (never committed) as
`SPOTIFY_CLIENT_ID=…` and `SPOTIFY_CLIENT_SECRET=…`, then run `npm run spotify-data` and
commit `src/data/catalog` and `scripts/spotify-progress.json` and
`scripts/genre-progress.json`. Spotify's request quota is
shared by every app on the developer account, so a run makes at most 300 requests
(`MAX_REQUESTS=…` changes that), one every 1.5 seconds, and stops by itself if Spotify asks
for a long pause. Running it again carries on where it stopped, and once everything is
looked up it makes no requests at all.

To look everything up without starting it again by hand, run `npm run fill-songs` (best
overnight). It does the same, but when Spotify stops it (300 requests, or a quota pause of
hours) it commits and pushes what it has to a branch of its own, `songs/fill-<date>`
(never `main`; it pulls `main` first if you are on it), looks up genres while it waits, and
carries on by itself after the pause (`BATCH_PAUSE_MIN=…`, default 60 minutes, when Spotify
doesn't say how long). It keeps the Mac awake while it runs and stops when every song is
looked up, or if Spotify asks for a pause of more than a day. `PUSH=0` commits without
pushing. Then open a pull request from the branch it printed.

New songs for a genre come from Wikidata rather than by hand: `GENRE=schlager npm run source-songs`
lists the genre's best-known songs (by how many Wikipedia languages have an article;
for schlager also every Melodifestivalen entry) in `scripts/sources/schlager.md`, and
`APPLY=1` adds the new ones to `scripts/candidates.json` (`TOP=…`, default 150).

Songs in bulk come from the charts: `SOURCE=sweden npm run chart-songs` reads a chart list
from English Wikipedia and writes every song in it, with the first year it charted, to
`scripts/sources/chart-sweden.md`, marking which ones are new. Look the list through, then
run it again with `APPLY=1` to add the new ones to `scripts/candidates.json`, and
`npm run fill-songs` to find them on Spotify. The chart year is often a year or more after
the release (a December single, an album track, an old song charting again), so check it
against the release year and correct it in `candidates.json` or `songs.json`. The catalogue
was gone through this way in December 2026; the songs still in `candidates.json` were not.
One source at a time:

- `sweden`: every number one in Sweden (Kvällstoppen 1962–1975, Topplistan since 1975);
- `tioitopp`: every number one on Tio i Topp (1961–1974);
- `uk`: UK singles since 1952: before 1995 the ones that reached the top 3, from 1995 the 50
  biggest top ten singles of each year (highest peak, then most weeks in the top 10;
  `MAX_PEAK=…`, `RECENT_FROM=…`, `RECENT_TOP=…`);
- `billboard`: the top 40 of every Billboard Year-End Hot 100 since 1950 (`TOP_PER_YEAR=…`).

Songs from the charts have no genres to begin with. Once a song is found on Spotify it gets
them from its tags on MusicBrainz, or else from the song's genres on Wikidata, or else from
the artist's genres on Wikidata (only when exactly one music act has that name). Schlager is
never set this way, and a song by a Swedish artist in one of the popular genres is Swedish
pop too. A song none of them know anything about gets no genre, and isn't in **By genre** (624 songs in December 2026).

To fill and check one genre at a time, run `GENRE=schlager npm run spotify-data`
(any of the 16 genre ids). `RETRY=1` searches that genre's songs that weren't found before again. Only that genre's songs are looked up and tagged, and
`REVIEW.md` then lists every song in the genre, oldest first, with a Spotify link.

## Finding music videos

Catalogue songs get their YouTube music video ahead of time, saved with the song in `songs.json` as
`"youtube": "<video id>"`, so a game asks YouTube nothing. `npm run youtube-data` fills them in, locally like
`spotify-data` (not both at once, since both write `songs.json`):

1. **Wikidata** first, for free: many songs list their video (property P1651), found by the song's
   Spotify id or by its title and performer.
2. **YouTube search** for the rest. YouTube gives a Google Cloud project 100 free searches a day, so a run
   does 95 songs and stops by itself (`MAX_SEARCHES=…` lowers that). Songs in the ready-made decks go
   first, starting with the deck that has the smallest share of videos, and then the best-known songs: those with
   articles in the most Wikipedia languages (`scripts/song-fame.json`; run `npm run song-fame` after adding
   songs, free and without a key). YouTube's day starts at 9:00 Swedish time; the next run carries on where this one stopped.
3. **Every video is checked** (1 unit per 50 videos): public, allowed on other sites, not age-restricted,
   shown in Sweden and 1–15 minutes long. The title and channel must name the song and the artist, and
   live versions, covers, remixes and karaoke are left out. The official video wins, then other uploads
   of the song, then YouTube's own audio uploads ("Artist - Topic", a still picture), and lyric videos last.
   Those two get `"youtubeShowsTitle": true`, so the game covers them until the answer.

Videos that someone has looked at are listed by YouTube id in `src/data/catalog/videoAnswers.json`: `whole` shows the
answer the whole time (a record cover with the names on it), `opening` in the first 5 seconds (covered only when songs
play from their beginning), and `clear` doesn't show it, whatever `youtubeShowsTitle` says. The daily job can't see the
pictures, so a new ordinary music video that opens with its title shows until its id is added to `opening`.

### Checking how videos start

This needs a computer with a browser, since YouTube doesn't let the cloud see the videos.

1. `npm ci`, then `npm run dev`, and open `/scripts/check-videos.html` at the address it prints. It lists every
   ordinary music video that nobody has looked at, the daily job's included.
2. Nine videos play their first 5 seconds without sound. Press **Shows the answer** under those where the picture shows
   the song's name, the artist, the year, or the film or game it is from. YouTube's own title bar at the top doesn't count: the
   game covers it. Press **Didn't play** if a video never started. Then **Next 9**, which saves the page in this browser.
3. Stop whenever you like: the page opens where you were. **Download videoAnswers.json** gives the file with everything
   so far. Put it in `src/data/catalog/`, run `npm test`, and commit it.

Without a key, only the Wikidata step runs, and its videos are checked with YouTube's public oEmbed
endpoint instead (free): whether the video exists and may be shown on other sites, and its title and
channel, but not its length, age limit or countries. The TV screen skips a video that won't play.

### The daily job

`.github/workflows/youtube-videos.yml` runs this every day at about 9:30–10:30 Swedish time, and by hand under
**Actions → Find YouTube videos → Run workflow**. The site's YouTube key only works from the site's
address, so the job needs a key of its own:

1. In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an API key. Under
   **API restrictions**, pick only **YouTube Data API v3**. Leave **Application restrictions** at **None**.
2. In the repository, under **Settings → Secrets and variables → Actions → Secrets**, save it as
   `YOUTUBE_SEARCH_KEY`. A secret, not a variable: this key works from anywhere, so it must stay hidden.

`main` only takes pull requests, so the job keeps what it finds in `found.json` on the branch
`youtube-videos` (one commit, replaced each day) and then starts the deploy, which adds the videos to
`songs.json` while it builds the site. Don't delete that branch. A video in `songs.json` on `main` stays
unless the job finds that it no longer plays; every Monday it checks them all. To move the found videos
into `main`: `git fetch origin youtube-videos && git show FETCH_HEAD:found.json > /tmp/found.json`, then
`npm run youtube-found -- add /tmp/found.json`, and open a pull request.

### Running it yourself

Put the same kind of key in `.env.local` as `YOUTUBE_API_KEY=…`. Commit `src/data/catalog/songs.json` and
`scripts/youtube-progress.json` after a run. Songs without a video are listed in the progress file and
not searched again (`RETRY=1` searches them again); `GENRE=…` does one genre, and `RECHECK=1` checks the
saved videos again, looks anew for those that were removed or blocked, and marks the rest with
`youtubeShowsTitle` where it fits (works without a key too). The rules are in
`src/youtube/musicVideo.ts`.
