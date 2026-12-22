# The Music Quiz

**▶ Play it here: <https://dybecks.github.io/the-musicquiz/>**

A party game about music history. A mystery song plays, and the player or team
whose turn it is places it on their timeline: before, after or between the
years they already have. Get it right and the card joins the timeline, so every
correct answer leaves smaller gaps and the next guess gets harder. The first to
collect the target number of cards (10 by default) wins.

It runs in the browser on a phone, tablet or laptop that everyone gathers around.

## How a game goes

1. Add the players or teams and choose how many cards are needed to win.
2. Everyone gets one random face-up starting card (title, artist, year).
3. On your turn the song starts by itself (or press **Play song**) and you listen. The title stays hidden.
4. Tap the gap on your timeline where you think the song belongs and **Lock in guess**.
5. The song is revealed. A correct placement adds the card to your timeline; a
   wrong one discards it and shows where it really belonged. Songs from the same
   year as a neighbouring card count as correct on either side.
6. Play passes to the next player. The first to reach the target (10 cards by default)
   wins, in every game mode. Games from Spotify playlists keep fetching new songs from the
   chosen playlists as the deck runs low, and if the deck empties before they arrive the
   next song waits for them. Ready-made and genre lists put all their songs in the deck
   from the start. Only when a list has no new songs left are the songs that were placed
   wrong shuffled back in, and only when there are none of those either does the most
   cards win.

Use **Skip song** if a track can't be found or played; it draws a new song
without using up the turn. The game is saved in the browser, so a reload doesn't lose it.

## Game modes

On the **Players & play** screen the host picks a game mode:

- **Classic**: the game as described above.
- **Bonus questions**: while the song plays, the team also answers a multiple-choice
  question about it: who performs it, what it's called, or for soundtrack songs which film,
  show, game or musical it's from. A right answer gives a ⭐ bonus point, and cards plus
  stars count toward the target. The questions are made from the song catalogue: the
  wrong answers are other songs' artists, titles or works, preferably from nearby years, so
  every deck works without writing questions by hand. With phones, every team member votes
  for an answer as well as a spot, and the answer with the most votes counts.
- **Steal**: a song placed wrong goes to the next team, who can steal it by placing it right
  on their own timeline. Then they play their own turn as usual.
- **Power-ups**: every team starts with one 🪙 coin and earns one per right placement. On
  their turn, before locking in, they can buy a 💡 hint (the song's decade, 1 coin), a 🔁
  second chance (one more try after a miss, 2), or one attack: 🧊 freeze another team so it
  misses its next turn (2), or 🫳 grab a random card from another team's timeline (3; they
  keep at least one). Phones on the team whose turn it is can buy them too.
- **Sudden death**: one wrong placement and the team is out. The last team left wins, or the
  first to reach the target.
- **Decade duel**: the team also guesses which decade the song is from, among four in a row.
  A right guess gives a ⭐.
- **Betting**: before locking in, the team bets 0 to 3 ⭐ on how sure it is. A right placement
  wins the bet, a wrong one loses it (stars can go below zero).
- **Speed round**: 30 seconds to lock in from when the song starts. When the time runs out
  the turn is lost; a right placement with 15 seconds or more left gives a ⭐.
- **Intro challenge**: only the first 2 seconds play, and a right placement gives 2 ⭐ on top
  of the card. The host can play the intro again, or a longer clip (5 s for 1 ⭐, 10 s for none).
- **Same song**: every team places the same song on its own timeline. The teams lock in one
  after another while the song plays (with phones, only the team whose turn it is sees its own
  votes), and nobody sees where the others put it until all have locked in. Then every team that
  placed it right gets the card, so several teams can reach the target on the same song and win
  together. A song nobody got right goes back in the pile for later. Each new song starts with
  the next team, so everyone gets to go first in turn.
- **Name that song**: no timelines to place on. Everyone listens to the same song, and the first to
  buzz in says the artist and title (or the film, show or game it's from) out loud. Without phones the
  host taps the team that called out first; with phones everyone has a **Buzz!** button. The song pauses,
  and the other teams judge the answer on their phones, where they see the right one (playing alone,
  the team judges itself). A right answer gives the team the song as a point; a wrong one gives nobody
  anything, and **Nobody knows it** on the host's screen shows the answer. First to the target wins.

In the modes with ⭐, cards plus stars count toward the target.

Under the modes, **Where songs start** picks where each song starts playing: from the beginning
(as before), in the middle (halfway in, often right in a chorus), or anywhere (a random spot 15–75%
into the song). It always leaves at least 20 seconds to hear, and the intro challenge always starts at
the beginning. The jump happens once the song plays and its length is known (`startPositionMs`).

The rules are in `src/game/engine.ts` (`GameMode`, `makeQuestion`, `scoreOf`, `applyPower`, `nextTurn`).

## Playing together on phones

The host's device plays the music, and everyone else can follow along on their own phone or computer.
Playing over a video call? Each phone can play the music too (see step 2).

1. Invite people before the game starts, on the **Players & play** screen, or at any time
   during a game: tap **Share a game code**. A four-letter code appears (and
   **Share link** sends a `?join=CODE` link). The room stays open from game to game
   (**Play again**) until **Stop sharing** or **End game**, which sends every phone
   out of the game right away.
2. On a phone, open the game, tap **Join a game on this phone**, type the code and a name,
   or just open the link. Everyone gets a random emoji as a profile picture (tap it for
   another one), shown next to their name, also on their votes. Joining asks **Where will
   you hear the music?**: **From the host's device** (same room) or **On this device**
   (for example on a video call). On this device the phone plays the same song in a hidden
   Spotify or YouTube player and follows the host's player: play, pause, and where in the
   song it is (the host sends its position on every change and every 10 seconds; a phone
   more than 2 seconds off jumps there). It can be switched any time on the phone with the **Music: Host’s device / This device** buttons at the top of its screen, and the
   host's share panel marks those phones with 🎧. A browser that isn't logged in to Spotify
   only plays a 30-second clip from the Spotify embed, which can't follow the host's spot;
   the phone says so. Some phones won't start sound by themselves: then a **Start the sound
   here** button appears. With YouTube music the phone has a volume slider; Spotify's embed
   can't be turned down from the page, so there the device's own buttons are the volume.
   A phone that joined without being asked (a saved game from before) is asked on its game screen.
3. Pick a team. Before the start the teams are the names typed in setup, so a renamed or
   added team shows up on the phones right away. The host picks a team too (or
   **Just running the game**) in the same panel.
4. When it's your team's turn, tap the spot on the timeline where you think the song
   belongs. Everyone sees the team's votes as emoji-and-name tags on the spots.
5. Each team member, the host included, taps **Lock in my vote**. When everyone on the
   team who is connected has locked in, the spot with the most votes is the guess. If the
   votes are split evenly, the team agrees on one spot and locks in again. Changing a vote
   unlocks it.
6. After the reveal, the next song starts as the host chose under **Who starts the next
   song**: **Most players** (more than half of the connected phones tap **Next song**; the
   default), **Any player** (one tap is enough) or **Only me**. With the first two, phones
   can also play and pause the song. The host's own **Next** button always works.

Team members can rename their own team from their phone (**✎ Rename**), and the host can
rename any team with ✎ in the share panel; the new name shows everywhere and is kept for the
next game. The host taps a player's name in the share panel to move them to another team
or **Remove from the game**. A removed phone is sent out at once and can't join that game
again until the host taps **let back in**.

Everything that happens is sent to every device as it happens: votes, lock-ins, team
changes, the reveal, whether the song is playing, and the spot the host has tapped when
deciding for a team they aren't on. Phones never receive the song that is playing, only the
timelines, votes and the reveal, except the phones that chose to play the music themselves: they
get its Spotify track or YouTube video id (sent to them alone, never in what every phone sees). The host can still tap a spot and lock in for a team, for
example when someone's phone stops responding, and a team with nobody on a phone plays on the
host's screen as before. Phones reconnect by themselves after a reload or a dropped
connection, and so does the room after the host's page reloads. A phone that drops out for
a few seconds is still counted as in the game, with its vote and lock kept, and no screen
shows anything about it unless it stays away for more than eight seconds.

### The TV screen

For a host who leads the game without playing: tap **📺 TV screen** at the bottom of the game and
connect that device to the TV (HDMI, AirPlay or Chromecast). The screen then shows only the game: the
song's music video big, every team's timeline side by side (the team whose turn it is outlined, with its
votes on the gaps), the scores, and the answer and fun fact under the video. There are no buttons to
answer on it: everyone answers on their phones (it shows the code to join with until someone has), and the
phones start the next song. Only when the host has chosen **Only me** under **Who starts the next song**,
or no phone is connected, does the TV screen show a **Next** button. **Leave the TV screen** goes back;
the choice is kept in that browser.

The TV screen plays only music videos, with their own sound: Spotify isn't used at all. Songs without a
video (`"youtube"` in `songs.json`, see "Music videos" below), or whose video won't play here, are skipped
by themselves. **Show the video: All the time / After a countdown / Only at the answer** decides when the
video shows (all the time by default); until then a vinyl covers it, while the sound plays. Name that song, the intro challenge and bonus questions always wait for the
answer. The code: `tv` in `Game.tsx`.

**🎬 Music videos** at the bottom of the normal game screen shows the videos there too (kept in that browser):
a song with a video plays as the video, with its own sound, and any other song plays as usual, so nothing is
skipped (`src/youtube/videoFirst.ts`). On both screens, so the video doesn't give the song away before the
answer with **After a countdown** (`src/youtube/videoCover.ts`; the record counts down to the video, and
the cover says why it is covered):

- the vinyl covers it while it isn't playing (YouTube then shows the title and other videos), in its first
  12 seconds (many videos show the artist and the song's name in a corner then) and its last 20 (credits and
  YouTube's end screen);
- videos that show the title or the cover the whole time (lyric videos, still pictures: `"youtubeShowsTitle"`
  in `songs.json`) stay covered until the answer;
- **All the time** covers none of that. On every setting the video is zoomed in a little so YouTube's bars
  fall outside the screen, and its top strip (where YouTube shows the title) stays covered until the answer.

### Adding your own songs from a phone (optional)

Joining needs no Spotify login. Anyone who wants to can tap **Add songs from my Spotify**
on their phone, log in to Spotify there, tick some of their playlists and send about 40
songs at a time (**Send more songs** fetches more). Songs sent before the start join the
deck when the game starts; songs sent during a game go straight into the deck. While the
game's Spotify app is in development mode, their account must be listed under **User
Management** in the Spotify dashboard, like any other login.

Without a login, a phone can **paste song links** instead: in the Spotify app, select songs
in any playlist (a friend's too) and copy them, or use **Share → Copy link** on one song.
Since March 2026 Spotify only lets development-mode apps read the songs of playlists the
logged-in person owns, so a link to a whole playlist can't be read; links to single songs
can. The phone sends the track ids to the host. Songs in the game's own catalogue cost no
requests; the others are looked up with `GET /tracks/{id}` (one request each, at most 50
per paste) using the host's login, and are skipped when the host isn't logged in. The host
can paste links too, under **Make your own → Paste song links**. The code:
`src/spotify/songLinks.ts` (reading the links) and `songsFromLinks` in
`src/spotify/listening.ts`.

The phones talk to the host directly over WebRTC ([PeerJS](https://peerjs.com/)); the
free public PeerJS server only puts them in touch, so the game still needs no backend.
Some networks (strict mobile carrier or company NATs) block direct connections; being on
the same Wi-Fi works best. To use your own PeerJS server, set `VITE_PEER_HOST`
(and optionally `VITE_PEER_PORT`, `VITE_PEER_PATH`, `VITE_PEER_SECURE=false`).

When a direct connection can't be made, the link has to go through a TURN relay. The game
tries PeerJS's free relay, which is often down. For a relay that works, get TURN credentials
(for example the free tier of [Metered](https://www.metered.ca/stun-turn) or
[Cloudflare](https://developers.cloudflare.com/realtime/turn/)) and set the repository
variables `TURN_URLS` (comma-separated, e.g. `turn:host:80,turns:host:443?transport=tcp`),
`TURN_USERNAME` and `TURN_CREDENTIAL` (locally `VITE_TURN_URLS` etc.). The relay password
ends up in the site's code, like any browser-side key, so use a relay with a usage cap.
A phone that hasn't got through after about half a minute says so and suggests what to try,
and keeps trying.

The code: `src/multiplayer/protocol.ts` (messages, votes and what phones see, tested in
`protocol.test.ts`), `src/multiplayer/connection.ts` (the connections),
`src/multiplayer/useHostRoom.ts` (the host side), `src/components/SharePanel.tsx` (inviting),
`src/components/Remote.tsx` (the phone), `src/components/ListenHere.tsx` (music on the phone) and `src/components/AddMyMusic.tsx` (songs from a phone).

## Song decks

Under **Which songs?** the host ticks one or more decks; songs from several decks are
shuffled together, and a song that appears in two decks is only used once.

| Deck | Songs | Range |
| --- | --- | --- |
| Classic hits | 160 | Well-known songs from the 1950s to today |
| Swedish favourites | 50 | Swedish artists, from Jan Johansson (1964) to Loreen (2023) |
| Melodifestivalen winners | 65 | Every winner, from Siw Malmkvist (1959) to Felicia (2026) |
| Eurovision winners | 72 | Lys Assia (1956) to Dara (2026); only 2001's "Everybody" is missing, since Spotify doesn't have the original |
| Party anthems | 56 | Disco, dance and floor-fillers, The O'Jays (1972) to Kylie Minogue (2023) |
| Summer hits | 53 | Sunny songs, from Pérez Prado (1949) to Shaboozey (2024) |
| Love songs | 53 | Ballads and love songs, Ella & Louis (1950) to Lady Gaga & Bruno Mars (2024) |
| Movie songs | 52 | The Wizard of Oz (1939) to Barbie (2023) |
| Musicals | 52 | Oklahoma! (1943) to Beetlejuice (2019) |
| TV themes | 53 | Peter Gunn (1958) to Wednesday (2022) |
| Video game music | 58 | Super Mario Bros. (1985) to Baldur's Gate 3 (2023) |

All decks are lists of songs from the song catalogue (see **The song catalogue** below).
The theme decks (Swedish, Melodifestivalen, Eurovision, party, summer, love) may share songs with each other and
with Classic hits; a song in two ticked decks is still only played once.
The four soundtrack decks only hold songs written
for the film, show, game or musical, so the year on the card is the year that work first
came out: the film's release, the show's premiere, the game's first release, or the
musical's first major production (or concept album, as for Evita). Cards say where the
song is from. Some video game music, Nintendo's in particular, isn't on Spotify;
songs Spotify doesn't have under their title and artist were taken out of the decks.

## The song catalogue

Every song the game knows is one row in `src/data/catalog/songs.json`:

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
`npm run fill-songs` to find them on Spotify. One source at a time:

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
pop too. A song none of them know anything about gets no genre, and isn't in **By genre**.

To fill and check one genre at a time, run `GENRE=schlager npm run spotify-data`
(any of the 16 genre ids). `RETRY=1` searches that genre's songs that weren't found before again. Only that genre's songs are looked up and tagged, and
`REVIEW.md` then lists every song in the genre, oldest first, with a Spotify link.

### Music videos

Catalogue songs get their YouTube music video ahead of time, saved with the song in `songs.json` as
`"youtube": "<video id>"`, so a game asks YouTube nothing. `npm run youtube-data` fills them in, locally like
`spotify-data` (not both at once, since both write `songs.json`):

1. **Wikidata** first, for free: many songs list their video (property P1651), found by the song's
   Spotify id or by its title and performer. In December 2026 that covered about 470 of the 1,223 songs.
2. **YouTube search** for the rest. A search costs 100 of an API key's 10,000 free units a day, so a run
   does about 90 songs and stops by itself (`MAX_UNITS=…` lowers that). Songs in the ready-made decks go
   first. YouTube's day starts at 9:00 Swedish time; the next run carries on where this one stopped.
3. **Every video is checked** (1 unit per 50 videos): public, allowed on other sites, not age-restricted,
   shown in Sweden and 1–15 minutes long. The title and channel must name the song and the artist, and
   live versions, covers, remixes and karaoke are left out. The official video wins, then other uploads
   of the song, then YouTube's own audio uploads ("Artist - Topic", a still picture), and lyric videos last.
   Those two get `"youtubeShowsTitle": true`, so the game covers them until the answer.

Without a key, only the Wikidata step runs, and its videos are checked with YouTube's public oEmbed
endpoint instead (free): whether the video exists and may be shown on other sites, and its title and
channel, but not its length, age limit or countries. The TV screen skips a video that won't play.

The site's YouTube key only works from the site's address, so searching needs a key of its own: in
Google Cloud, create an API key limited to the YouTube Data API v3 (no website limit) and put
`YOUTUBE_API_KEY=…` in `.env.local`. Commit `src/data/catalog/songs.json` and
`scripts/youtube-progress.json` after a run. Songs without a video are listed in the progress file and
not searched again (`RETRY=1` searches them again); `GENRE=…` does one genre, and `RECHECK=1` checks the
saved videos again, looks anew for those that were removed or blocked, and marks the rest with
`youtubeShowsTitle` where it fits (works without a key too). The rules are in
`src/youtube/musicVideo.ts`.

## Setting up a game

Setup asks one thing per screen, in three steps:

1. **Spotify:** play with a Spotify login or without one. Choosing a login sends you to
   Spotify right away (with permission to read your playlists), and you come back to step 2.
   This choice also decides how the music plays: with a Premium login it plays right here
   in the browser, otherwise through the hidden Spotify player.
2. **Music:** **Ready-made lists** or **Make your own**.
   - **Ready-made lists:** tick one or more of the decks above. No Spotify requests.
   - **Make your own:** **By genre** (works without login) or **From my playlists**
     (needs the login), or
     **Use my last list** to play the list built last time again without any requests.
3. **Players & play:** players or teams, cards needed to win, and **Start game**.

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

### By genre

Pick 1 to 4 genres and a year span. The list is every song in the song catalogue tagged
with one of the genres, from those years, each with its Spotify id. Building and playing
it makes **no Spotify requests** at all and works without a login. If a pick has fewer than
5 songs, the game asks for more genres or a wider year span.

### From my playlists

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

## Decades

With ready-made lists, the game spreads the songs evenly over the decades: each
draw picks a decade first and then a song from it, so a deck that is mostly recent
music still brings up older songs regularly (`spreadByDecade` in `src/game/engine.ts`).
A list you make yourself is simply shuffled.

## Fun facts

When a song is revealed, a short fun fact appears under the card.

Songs in the built-in decks have facts written for them in `src/data/facts.ts`
(345 of the 360 songs). They need no network, so they appear right away. To add one, append
`[title, artist, fact]` to the deck's list; `facts.test.ts` checks that the title and artist
match a song. Leave a song out rather than add a fact you aren't sure of. Every written fact
also has a Swedish version in `src/data/facts.sv.ts`, shown when the game is in Swedish;
`facts.test.ts` fails if one is missing, so add both.

Every other song, including your own lists, gets a few lines from Wikipedia in the
game's language (English or Swedish Wikipedia) instead, with a link to the article. If the song has no article of its own, the
lines are about the artist; soundtrack songs only get lines about the song itself. The
lookup starts while the song is playing, so it is usually ready when the guess is locked in.

A Wikipedia article is only used when its title matches the song (or artist) and the
text names the artist (or the film, show, game or musical), so a song that shares its
title with another doesn't get the other song's facts. When nothing matches, or Wikipedia
can't be reached, the reveal shows no fact. Wikipedia's API needs no key and works from
the browser.

The code: `src/facts/index.ts` (picks the fact), `src/facts/wikipedia.ts` (the lookup,
tested in `wikipedia.test.ts`) and `src/data/facts.ts` (the written facts).

## Pictures at the reveal

The revealed song comes with a picture:

- **Soundtrack songs** (film, TV, game and musical decks) show the work's main image on
  English Wikipedia, usually its poster, cover art or logo. The article must be titled like
  the work, be described as a film, show, game or stage work, and not be about another year,
  so "Barbie" shows the 2023 film rather than the doll, and the 1982 Knight Rider isn't
  shown the 2008 remake. About 150 of the 158 works in the decks get one; the rest (shows
  like Friends whose infobox image is a wide logo that Wikipedia doesn't offer as the page
  image) fall back to the album cover, which for soundtracks is usually the soundtrack's
  cover art anyway.
- **Every other song**, including your own lists, shows its album cover from Spotify's
  public oEmbed endpoint. It needs no login and doesn't count toward the Spotify API quota.

The same picture shows as a small thumbnail on the right of every card on the timelines.

Both work straight from the browser, on the host and on the phones. The lookup starts
while the song plays, so the picture is usually ready at the reveal. When nothing is
found, or the network fails, the reveal simply has no picture. Posters and album covers
are copyrighted; they are loaded from Wikipedia's and Spotify's own servers at reveal time
and never copied into the game.

The code: `src/facts/artwork.ts` (tested in `artwork.test.ts`) and
`src/components/SongArt.tsx`.

## Languages

The whole site is in English and Swedish. The **EN / SV** switch in the top corner changes
the language right away, mid-game too, and is remembered on that device. The first time,
the game picks Swedish if the browser's language is Swedish, otherwise English. Each phone
that joins a game has its own language, so a Swedish host and an English-speaking guest
each see the game in their own language.

Every text a player can see lives in `src/i18n/en.ts` and `src/i18n/sv.ts`. To add or
change a text:

1. Add it to `en.ts`, in the section for the screen it belongs to. Texts with numbers or
   names in them are functions, like `` songsLeft: (n: number) => `${n} songs left` ``.
2. Add the Swedish version to `sv.ts`. The build fails until you do: `sv.ts` must have
   exactly the same texts as `en.ts`.
3. Use it: `const t = useT()` in a component (`t.game.songsLeft(n)`), or `msg()` in other
   code, such as error messages. Wrap a text in `<Rich text={…} />` to show `**bold**` parts.

`src/i18n/i18n.test.ts` fails if a component, a `title`/`aria-label`/`placeholder`, an
error message or a `confirm()` has text written straight into it, so no English-only
text slips in. Song titles, artists and team names are never translated.

## Music playback

Step 1 of setup decides how the music plays:

| Step 1 choice | What you get |
| --- | --- |
| Log in with Spotify (Premium) | Full songs via the [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk). The browser tab becomes a Spotify device. If it can't start, the game offers the hidden player instead. |
| Log in with Spotify (Free) | The hidden player below, for any song. |
| Play without login | A covered-up [Spotify Embed](https://developer.spotify.com/documentation/embeds) player. Uses the songs that have a known Spotify id. Full songs if the browser is signed in to Spotify, otherwise 30-second previews. |
| Play from YouTube | A covered-up [YouTube player](https://developers.google.com/youtube/iframe_api_reference) playing the videos of a YouTube playlist. No Spotify needed. See "YouTube playlists" below. |

### YouTube playlists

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

### Spotify setup (only for "Log in with Spotify")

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

## Screen sizes and Android

The layout adapts to the screen (`src/styles.css`, "Screen sizes"):

| Screen | Layout |
| --- | --- |
| Phones, upright | One column. Pick a gap on the timeline and **Lock in guess** shows up beside it. |
| Phones on their side, upright tablets | Two columns: the turn and the play button stay put on the left, the timeline scrolls on the right. Short landscape screens get tighter spacing. |
| Computers and other wide windows (1000px+ wide, 560px+ tall) | The timeline is a row, oldest on the left, with big years and pictures; the turn is above it, and **Lock in guess** shows up under the gap you pick. The cards share the width, so all of them fit, and go on to a second row in narrow windows. **Name that song** keeps two columns for its buzzer. Setup shows its choices side by side. |

Text scales with the screen width, buttons are at least 44px tall for fingers, and
on phones with a notch or gesture bar the content stays inside the safe area.

### Getting ready for an Android app

The game is a Progressive Web App: `public/manifest.webmanifest`, icons in `public/icons/`
and a service worker (`public/sw.js`) that caches the game's own files (never Spotify).
On Android, Chrome's **Add to Home screen / Install app** already gives a full-screen
app with its own icon.

To publish on Google Play, the plan is a **Trusted Web Activity**: a small Android app that
opens the deployed site in Chrome without browser UI. It keeps one codebase, and the Spotify
login keeps working because the redirect URI stays `https://dybecks.github.io/the-musicquiz/`.

1. Generate the Android project from the manifest with [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap)
   (`npx @bubblewrap/cli init --manifest https://dybecks.github.io/the-musicquiz/manifest.webmanifest`)
   or [PWABuilder](https://www.pwabuilder.com/).
2. Publish a Digital Asset Links file proving the site and app belong together. A TWA checks it at
   `https://dybecks.github.io/.well-known/assetlinks.json`, the root of the domain rather than
   `/the-musicquiz/`, so it has to be served from a `dybecks.github.io` repository or a custom domain.
3. Build the signed bundle and upload it to the Play Console.

Still to work out:

- **Playback on Android.** Spotify's Web Playback SDK ("Log in with Spotify") doesn't support mobile
  browsers, so on phones the hidden Spotify player is the option that works. Full in-app
  playback on Android would need Spotify's native Android SDK, so a native wrapper (for example
  Capacitor) instead of a TWA.
- Test on real devices (small phones, foldables, tablets), and add Play Store screenshots and a privacy policy.

## Deployment

Every push to `main` runs the tests, builds the app and deploys it to GitHub Pages at
<https://dybecks.github.io/the-musicquiz/> (`.github/workflows/deploy.yml`). Pull requests
run the tests and build but don't deploy.

One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
To deploy with a different Spotify app, set a repository variable `SPOTIFY_CLIENT_ID`
(Settings → Secrets and variables → Actions → Variables).

## Development

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # game-rule tests
npm run build      # type check + production build in dist/
```

The project is Vite + React + TypeScript. The pieces:

- `src/game/engine.ts`: the rules as pure functions (deal, place, reveal, next turn, win).
- `src/data/catalog/`: the song catalogue (`songs.json`) and the ready-made decks as id
  lists (`decks.json`); see [The song catalogue](#the-song-catalogue).
  `src/data/decks.ts` combines the chosen decks.
- `src/spotify/`: login (`auth.ts`), Web API calls (`api.ts`) and the playback options (`playback.ts`).
- `src/components/`: setup screen, game screen and timeline.
- `src/i18n/`: the English and Swedish texts (see [Languages](#languages)).
