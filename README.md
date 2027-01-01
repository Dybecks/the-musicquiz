# The Music Quiz

**▶ Play it here: <https://dybecks.github.io/the-musicquiz/>**

A party game about music history. A mystery song plays, and the player or team
whose turn it is places it on their timeline: before, after or between the
years they already have. Get it right and the card joins the timeline, so every
correct answer leaves smaller gaps and the next guess gets harder. The first to
collect the target number of cards (10 by default) wins.

It runs in the browser on a phone, tablet or laptop that everyone gathers around.

**Playing:** [How a game goes](#how-a-game-goes) · [Game modes](#game-modes) ·
[Phones](#playing-together-on-phones) · [Song decks](#song-decks) · [Setting up](#setting-up-a-game)

**Building:** [Development](#development) · [Deployment](#deployment) · [Languages](#languages) ·
[Song catalogue](docs/song-catalogue.md) · [Playback, Spotify and YouTube](docs/music-playback.md)

## How a game goes

1. Choose **Teams** or **Everyone for themselves**, add who plays, and choose how many cards are needed to win.
2. Everyone gets one random face-up starting card (title, artist, year).
3. On your turn the song starts by itself (or press **Play song**) and you listen. The title stays hidden.
4. Tap the gap on your timeline where you think the song belongs and **Lock in guess**.
5. The song is revealed. A correct placement adds the card to your timeline; a
   wrong one discards it and shows where it really belonged. Songs from the same
   year as a neighbouring card count as correct on either side.
6. Play passes to the next player. The first to reach the target (10 cards by default)
   wins, in every game mode, but everyone who still has a turn that round and could catch up gets it
   first. Then the highest score wins. At a tie the game goes on until someone leads alone after a
   round. The scoreboard marks a team that wins with one more point (🔥 1 to go). Once it is decided, the game goes straight to the final standings,
   with the last song's title and year at the top. Every song there has a play button to hear it again,
   on the phones too (it plays on the host's device, unless only the host may move on). Games from Spotify playlists keep fetching new songs from the
   chosen playlists as the deck runs low, and if the deck empties before they arrive the
   next song waits for them. Ready-made and genre lists put all their songs in the deck
   from the start. Only when a list has no new songs left are the songs that were placed
   wrong shuffled back in, and only when there are none of those either does the most
   cards win (a tie is then shared).

Use **Skip song** if a track can't be found or played; it draws a new song
without using up the turn. The game is saved in the browser, so a reload doesn't lose it.

## Game modes

On the **Players & play** screen the host picks a game mode. Those that are best with a screen everyone
sees say so (`BIG_SCREEN_MODES`). **Classic** and **Same song** can
also have extras added to them, as many as the host likes.

### Start here

- **Classic**: the game as described above.
- **Same song**: every team places the same song, each on its own timeline. **Who places when**
  picks whether they do it all at once (the default), locking in whenever they are ready, or take turns,
  with a new team starting each song. All timelines are on the host's screen together.
  Until every team has locked in, votes show only on the phones of the team itself: the host's screen
  (often a TV) and the other phones just see who has locked in, with the name box of that team turned green. A team that nobody has joined with a
  phone places on the host's screen. If a phone stops answering, the host can choose not to wait for that
  team, which then misses the song, or to lock in for the host's own team. Then every team that placed the song right gets the card, so
  several teams can reach the target on the same song and win together. A song nobody got right goes
  back in the pile for later. **Starting card** picks whether every team begins with the same card
  (the default) or one each.

### Quick ears

- **Name that song**: no timelines to place on. Everyone listens to the same song, and the first to
  buzz in says the artist and title (or the film, show or game it's from) out loud. Without phones the
  host taps the team that called out first; with phones everyone has a **Buzz!** button. The song pauses,
  and the other teams judge the answer on their phones, where they see the right one (playing alone,
  the team judges itself). Whoever buzzed in never gets to see the answer before the verdict: not on a phone that judges itself, and
  on the host's screen only a host on another team can show it. It is a vote: more than half of those who judge have to agree, and at a tie
  someone changes their vote. A host who isn't on a team decides at once on the host's screen. **Right** and **Wrong** can't be pressed for the first 3 seconds after a buzz,
  so nobody who was just too late to buzz hits one by mistake. A right answer gives the team the song
  as a point; a wrong one gives nobody anything, or with **Wrong answer: One point less** (chosen in setup or
  behind the gear, off from the start) costs the team a point, also below zero. The host can change a verdict
  that came out wrong: right under the answer, for any earlier song behind the gear, and on the result page, where
  the game goes on if the win no longer holds. Whoever buzzed in first is shown big on every screen, and
  in the TV screen it covers everything under the scores. **Time to say the answer** (5, 10, 15, 20 or 30
  seconds, or no limit; 10 from the start) counts down there from the buzz. When it runs out the screens say
  so, and the others still give the verdict. The gear changes it during the game. **Nobody knows it** on the
  host's screen shows the answer. The phones have a **Skip the song** button too: when
  everyone with a phone has tapped it, the answer shows and nobody gets a point. While the TV screen waits for a buzz, the standings are shown big where the
  video comes at the answer; then the video takes most of the screen, with the answer beside it. First to the target wins.
- **Intro challenge**: only the first 2 seconds play, and a right placement gives 2 ⭐ on top
  of the card. The host, or the team on turn from a phone, can play the intro again, or a longer clip (5 s for 1 ⭐, 10 s for none).
- **Speed round**: 30 seconds to lock in from when the song starts. When the time runs out
  the turn is lost; a right placement with 15 seconds or more left gives a ⭐.

### How big was the hit?

- **Streaming duel**: two songs meet, and every team says which has been played the most. No timelines. The
  host's screen shows both songs with their titles and plays them one after the other (25 seconds of the first, then the
  second; tap a song to hear it). Everyone answers on their phones at the same time, and a team without a phone on the
  host's screen. When all have locked in, the numbers count up, and every team that was right gets a point.
  Once the numbers are out, everyone's phone can pick which of the two songs (or videos) plays on the host's screen, unless only the host
  may move on, and the final standings list all the pairs with a play button on each song.
  First to the target wins. At a tie for the lead the game goes on until someone leads alone; only when the pairs run out is the win shared. **What counts** picks streams on Spotify (the whole world, all time) or
  views of the music video on YouTube. The songs come from the chosen music, but only those with a known
  number (setup says how many), and never two that are too close to call. The rules are in `src/game/duel.ts`, the screens in
  `src/components/duel/`, and the numbers in `src/data/catalog/plays.json` (`npm run song-plays` fetches new ones, see
  [docs/song-catalogue.md](docs/song-catalogue.md#how-often-the-songs-have-been-played)).

### Extras: extra points

Extras can be combined freely. **Classic** can have all six. **Same song** can have all but steal and
power-ups, since every team places every song: there is no next team to steal, and no turn of one's own.

- **Bonus questions**: while the song plays, the team also answers a multiple-choice
  question about it: who performs it, what it's called, or for soundtrack songs which film,
  show, game or musical it's from. A right answer gives a ⭐ bonus point, and cards plus
  stars count toward the target. The questions are made from the song catalogue: the
  wrong answers are other songs' artists, titles or works, preferably from nearby years, so
  every deck works without writing questions by hand. With phones, every team member votes
  for an answer as well as a spot, and the answer with the most votes counts.
- **Decade duel**: the team also guesses which decade the song is from, among four in a row.
  A right guess gives a ⭐.
- **Betting**: before locking in, the team bets 0 to 3 ⭐ on how sure it is. A right placement
  wins the bet, a wrong one loses it (stars can go below zero).

- With both bonus questions and the decade duel, each song asks one of the two.
- In **Same song**, every team answers and bets for itself. The other phones don't see its bet or votes.

### Extras: against each other

- **Steal**: a song placed wrong goes to the next team, who can steal it by placing it right
  on their own timeline. Which song it was, and where it belonged, stays secret on every screen until the
  steal is over. Then they play their own turn as usual. With a question on, only the first team answers it,
  and how it went (and its ⭐) shows when the steal is over.
- **Power-ups**: every team starts with one 🪙 coin and earns one per right placement. On
  their turn, before locking in, they can buy a 💡 hint (the song's decade, 1 coin), a 🔁
  second chance (one more try after a miss, 2), or one attack: 🧊 freeze another team so it
  misses its next turn (2), or 🫳 grab a random card from another team's timeline (3; they
  keep at least one). Phones on the team whose turn it is can buy them too.
  The hint isn't for sale while the question is about the decade.
- **Sudden death**: one wrong placement and the team is out. The last team left wins, or the
  first to reach the target. A missed steal puts nobody out. In **Same song**, nobody goes out on a song
  that no team got right, or for a song the host didn't wait for them on.

### In every mode

When the answer shows, a song that had stopped (after a buzz, the intro clip or a tap on pause) goes on by
itself. A pause after that stays.

In the modes and extras with ⭐, cards plus stars count toward the target.

Under the modes, **Where songs start** picks where each song starts playing: from the beginning
(as before), in the middle (halfway in, often right in a chorus), or anywhere (a random spot 15–75%
into the song). It always leaves at least 20 seconds to hear, and the intro challenge always starts at
the beginning. The player starts the song right at that spot (`StartAt` in `src/spotify/playback.ts`),
so the beginning isn't heard first: Spotify's browser player and remote speakers get the spot with the
play command (the length comes from the search, or one track lookup), the hidden Spotify player loads the
song to start there, and YouTube stays muted until it is there. Phones that play the music themselves
start where the host is the same way.

The rules are in `src/game/engine.ts` (`GameMode`, `Extra`, `EXTRAS_FOR`, `makeQuestion`, `scoreOf`, `applyPower`, `nextTurn`),
and the groups in `MODE_GROUPS` and `EXTRA_GROUPS`.

## The New Year quiz

**🎆 Nyårsquiz: hitsen 2026** on the first page (shown from 27 December to 3 January every year) is a
game of its own: no timelines, but the year month by month. Each month has its three most streamed songs in Sweden, played in
a mixed order. After each song every team gives it a place, 1 to 3, on their phone and locks in; when
all have locked in, the next song starts by itself, and after the third the teams come
up on the big screen one at a time: their own podium, then what was right and wrong, with fireworks for
all three right. Then the month's list and everyone's points. Earlier answers can be moved until the third is locked in. A team without a
phone answers on the host's screen. The host answers too when others on their team have phones: right away on a
phone, and on a bigger screen, which may be a TV, after tapping **Answer for …**.

The right no. 1 gives 2 points, no. 2 and no. 3 one each, and all three right one more. December
gives double. After December the teams are presented from last place up to the winner.

On those days (Swedish time, `partyDays.ts`) the pages before a game have fireworks too (`Eve.tsx`), instead
of the background picked on the device. On 31 December 2026 and 1 January 2027 a greeting with two photos also shows around the QR code and on the phones that wait
(`src/components/newyear/dybeck/`).

Each month's result shows how much the songs were streamed on Spotify in Sweden that month. The
songs, the streams and their sources are in `src/data/newYear2026.ts`, the rules in
`src/game/newYear.ts`, and the screens in `src/components/newyear/`. It isn't a `GameMode`: a game
with `newYear` in its state is this quiz.

## Playing together on phones

The host's device plays the music, and everyone else can follow along on their own phone or computer.
Playing over a video call? Each phone can play the music too (see step 2).

1. A QR code and a four-letter code show on the **Players & play** screen. Point a phone's camera at the
   QR code to join; the 📺 TV screen shows it too, until the first phone is there. **Share link** sends the same `?join=CODE` link.
   The screens of the host and the phones stay on for as long as they are in the game, where the browser allows it. (After **Disconnect all phones**, **Show a game code**
   brings a new one.) The room stays open from game to game
   (**Play again** goes straight to the players step, with the same music, teams and code) until **Disconnect all phones** or **End game**, which sends every phone
   out of the game right away.
2. On a phone, open the game, tap **Join a game**, type the code and a name,
   or just open the link. Everyone gets a random emoji as a profile picture (tap it for
   another one), shown next to their name, also on their votes. The music plays from
   the host's screen, and joining doesn't ask about it. Someone who is somewhere else (on a video call, say)
   taps **Play the music here too**, in the lobby or, during the game, in the section under the timeline. Then the
   phone plays the same song in a hidden Spotify or YouTube player and follows the host's player: play, pause, and where in the
   song it is (the host sends its position on every change and every 10 seconds; a phone
   more than 2 seconds off jumps there). **Turn off the music here** stops it, joining a game again starts out silent, and the
   host's share panel marks those phones with 🎧. A browser that isn't logged in to Spotify
   only plays a 30-second clip from the Spotify embed, which can't follow the host's spot;
   the phone says so. Some phones won't start sound by themselves: then a **Start the
   music** button appears. With YouTube music the phone has a volume slider; Spotify's embed
   can't be turned down from the page, so there the device's own buttons are the volume.
3. Pick a team. Before the start the teams are the names typed in setup, so a renamed or
   added team shows up on the phones right away. The host picks a team too (or
   **No, I’m just running the game**) in the same panel.
4. When it's your team's turn, tap the spot on the timeline where you think the song
   belongs. Everyone sees the team's votes as emoji-and-name tags on the spots.
5. Each team member, the host included, taps **Lock in my vote**. When everyone on the
   team who is connected has locked in, the spot with the most votes is the guess. If the
   votes are split evenly, the team agrees on one spot and locks in again. Changing a vote
   unlocks it.
6. After the reveal, the next song starts as the host chose under **Who can start the next
   song**: **More than half** (more than half of the connected phones that are on a team tap **Next song**; the
   default), **Anyone** (one tap is enough) or **Only me**. With the first two, phones
   can also play and pause the song. The host's own **Next** button always works.

**Everyone for themselves** (chosen under **Who is playing?** in setup) has no teams to pick: each phone that
joins is a player of its own, named after the person, with its own timeline. Those without a phone are
typed in on the host's screen and answer there. It works in every game mode. Two people with the same
name become "Anna" and "Anna 2". A phone that comes late joins the running game as a new player with
one card, or takes over a player whose phone is gone. All texts then speak to one player instead of a
team (`src/i18n/solo.ts`).

Team members can rename their own team from their phone (**✎ Rename**), and the host can
rename any team with ✎ in the share panel; the new name shows everywhere and is kept for the
next game. The host taps a player's name in the share panel to move them to another team
or **Remove from the game**. A removed phone is sent out at once and can't join that game
again until the host taps **let back in**.

Everything that happens is sent to every device as it happens: votes, lock-ins, team
changes, the reveal, whether the song is playing, and the spot the host has tapped when
deciding for a team they aren't on. Phones never receive the song that is playing, only the
timelines, votes and the reveal, except the phones that chose to play the music themselves: they
get its Spotify track or YouTube video id (sent to them alone, never in what every phone sees). After tapping **Answer for them here** the host can still place and lock in for a team, for
example when someone's phone stops responding (not in **Same song**), and a team with nobody on a phone plays on the
host's screen as before. Phones reconnect by themselves after a reload or a dropped
connection, and so does the room after the host's page reloads. A phone that drops out for
a few seconds is still counted as in the game, with its vote and lock kept, and no screen
shows anything about it unless it stays away for more than eight seconds.

### The TV screen

Everything fits without scrolling, the final result too. **⛶ Full screen** at the bottom hides the browser around the game,
the gear has the QR code for anyone who joins late, and the answer shows how many phones are ready for the next song.

For a host who leads the game without playing: tap **📺 TV screen** at the bottom of the game and
connect that device to the TV (HDMI, AirPlay or Chromecast). The screen then shows only the game: the
song's music video big (or, without videos, the record and at the answer the cover), every team's timeline side by side (the team whose turn it is outlined, with its
votes on the gaps; with **Same song** only who has locked in), the scores, and the answer and fun fact under the video. All the timelines are in view at once: the cards
shrink with the number of teams and the longest timeline (`src/components/fitBoards.ts`). **Timelines** (in the settings)
puts them beside the video, as one row per team under a bigger video, or hides them until the answer for the biggest
video. When every team has answered, the result and the song take the timelines' place beside the
video in all three, gliding there (`src/components/useSmoothMove.ts`),
and the timelines are small under the video meanwhile. When they were hidden until then, they get the
whole width and over half the height, with a smaller video and the answer above. There are no buttons to
answer on it: everyone answers on their phones (it shows the code to join with until someone has), and the
phones start the next song. A host who has picked a team isn't waited for there, and **Nobody knows it** (Name that song) is a small button on it. When no phone is connected in the team whose turn it is, the screen says so and offers to answer there instead. Only when the host has chosen **Only me** under **Who starts the next song**,
or no phone is connected, does the TV screen show a **Next** button. **Leave the TV screen** goes back;
the choice is kept in that browser.

The host's settings are behind the **⚙️ gear** in the header, on both screens, in a small box on top of the
game (`src/components/SettingsGear.tsx`): **Sound from**, **Show the video** and, on the TV screen, **Timelines**.

**Sound from** picks where the music comes from, there and on the last page of setup. It can be switched in the middle of a song, which then starts again from the
new place (`src/components/sound.ts`). When that song can't be played from there, the game asks before it
skips it:

- **Spotify**: the browser player or the hidden player, as chosen in setup, without videos.
- **YouTube, sound only**: YouTube's hidden player. Songs without a video are skipped.
- **🎬 Music videos**: the TV screen plays only songs with a video (`"youtube"` in `songs.json`, see
  [docs/song-catalogue.md](docs/song-catalogue.md#finding-music-videos)), with its own sound, and skips the
  others. The normal screen plays the others as usual, so nothing is skipped (`src/youtube/videoFirst.ts`).

Until the host has picked, the TV screen shows music videos and the normal screen doesn't. The choice is kept
in that browser. With music videos, **Show the video: All the time / After a
countdown / Only at the answer** decides when the video shows (all the time by default); until then a vinyl
covers it, while the sound plays. Name that song, the intro challenge and bonus questions always wait for the
answer. On the normal screen the video's place is taken only when there is something to see in it: it is left out
until the answer when the video waits for that, and for songs without a video. The code: `tv` and `stageHidden` in `Game.tsx`.

On both screens, so the video doesn't give the song away before the answer with **After a countdown**
(`src/youtube/videoCover.ts`; the record counts down to the video, and the cover says why it is covered):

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

When a direct link can't be made (some Wi-Fi routers, carriers and company networks won't
let one through), a phone that hasn't got through after 3 seconds also tries
a relay: the messages then go over a WebSocket through a free public MQTT broker.
There are three (`broker.hivemq.com`, `broker.emqx.io` and `test.mosquitto.org`), because
any one of them can be down, or its port blocked on a network: the host listens on all of
them from the moment it shares the game, and a phone knocks on all of them and stays with
the first one where the host answers. Whichever way (direct or relay) reaches the host first
is kept. The host keeps sending to relay phones even while the PeerJS server can't be
reached. Like the PeerJS server, the brokers are open: anyone who knows a game's code could
read its messages (names, votes, the game state). Set `VITE_RELAY_URL` (comma separated) to
use other brokers. A phone that still hasn't got through says what it could reach
("Connection server: reached · Relay: not reached"), which tells what is blocked. The code:
`src/multiplayer/relay.ts`.

A TURN relay is the other way past such networks. The game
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

Under **Ready-made lists** the host ticks one or more decks; songs from several decks are
shuffled together, and a song that appears in two decks is only used once.

| Deck | Songs | Range |
| --- | --- | --- |
| Play everything | 5,924 | Every song in the catalogue, also those with no genre or list. Replaces the other choices |
| Classic hits | 160 | Well-known songs from the 1950s to today |
| Swedish favourites | 114 | Swedish artists, from Siw Malmkvist (1959) to KAJ (2025) |
| Melodifestivalen winners | 65 | Every winner, from Siw Malmkvist (1959) to Felicia (2026) |
| Eurovision winners | 72 | Lys Assia (1956) to Dara (2026); only 2001's "Everybody" is missing, since Spotify doesn't have the original |
| Party anthems | 125 | Disco, dance and floor-fillers, The O'Jays (1972) to Kylie Minogue (2023) |
| Summer hits | 53 | Sunny songs, from Pérez Prado (1950) to Shaboozey (2024) |
| Love songs | 53 | Ballads and love songs, Ella & Louis (1950) to Lady Gaga & Bruno Mars (2024) |
| Movie songs | 144 | The Wizard of Oz (1939) to KPop Demon Hunters (2025) |
| Musicals | 107 | Porgy and Bess (1935) to Beetlejuice (2019) |
| TV themes | 103 | Peter Gunn (1958) to The Rings of Power (2022) |
| Video game music | 145 | Pac-Man (1980) to Clair Obscur: Expedition 33 (2025) |

All decks are lists of songs from the song catalogue, `src/data/catalog/songs.json`: 5,924 songs, all
playable without a login. Adding songs, genres and music videos: [docs/song-catalogue.md](docs/song-catalogue.md).
The theme decks (Swedish, Melodifestivalen, Eurovision, party, summer, love) may share songs with each other and
with Classic hits; a song in two ticked decks is still only played once.
The four soundtrack decks only hold songs written
for the film, show, game or musical, so the year on the card is the year that work first
came out: the film's release, the show's premiere, the game's first release, or the
musical's first major production (or concept album, as for Evita). Music added to a game later,
like Pigstep in Minecraft, has the year it was added. Cards say where the
song is from. Some video game music, Nintendo's in particular, isn't on Spotify;
songs Spotify doesn't have under their title and artist were taken out of the decks.

## Setting up a game

Setup asks one thing per screen, in three steps:

1. **Sound:** how the music plays: **log in with Spotify**, **play without an account**, or **play from
   YouTube**. Choosing the login sends you to Spotify right away (with permission to read your
   playlists), and you come back to step 2. With a Premium login the music plays right here in the
   browser, otherwise through the hidden Spotify player. Spotify no longer tells the game whether an
   account has Premium, so the game tries the browser player first and switches if Spotify refuses.
2. **Music:** **Ready-made lists** or **Make your own**. With YouTube
   the lists hold the songs with a saved video, so no login or API key is needed.
   - **Ready-made lists:** tick one or more of the decks above. No Spotify requests.
   - **Make your own:** **By genre**, **From my playlists** (needs the login), **Paste song links**, or
     **Use my last list** to play the list built last time again. With YouTube: **By genre**,
     **From a YouTube playlist** (paste its link and check the years; needs an API key) or the last list.
3. **Players & play:** teams or everyone for themselves, the code for phones, the game mode, and then the rules, the sound and
   whether this screen opens as the 📺 TV screen. **Start game** stays in reach at the bottom.

A host who has played before can tap **Same music as last time** on the first step and go straight to the third.

**By genre:** pick 1 to 4 genres and a year span. The list is every song in the catalogue with one of
the genres (about 5,000 songs have one), from those years. It makes no Spotify requests and works
without a login. If a pick has fewer than 5 songs, the game asks for more genres or a wider year span.

**From my playlists:** tick any of your playlists. Songs are drawn at random from all of them, a few at
a time while you play. While the game's Spotify app is in development mode, only accounts added to it
in the Spotify dashboard can log in.

How playback, logins, limits and playlists work: [docs/music-playback.md](docs/music-playback.md).

## Which song comes next

Decades and genres take turns (`spreadSongs` in `src/game/engine.ts`), so a list that is
mostly recent pop still brings up older songs and other genres:

1. in a round, every decade comes up once and those from 1995 on three times (1995–1999 counts as its own), in random
   order but never the same decade twice in a row;
2. within that decade, the genre heard longest ago gets the turn (with **By genre**, only the genres you picked);
3. of those songs, a random one from a year that hasn't been played yet.

A decade with less than 1% of the songs is drawn together with the next one, and a genre with
only a few songs in a decade gets no turn of its own there, so **Play everything** doesn't keep
playing the same rare songs. Songs with no known genre, such as those from your own playlists, come up as often
as their share of the decade.

**Ready-made lists** take turns themselves, instead of the genres (`spreadLists`): the list heard longest
ago gets the turn, so a short list comes up as often as a long one. In it, the song comes from a decade
that hasn't been heard for a while, 7 of 10 times from 1995 on, and from a new year if there is one. With just one list, only the
decades and years are spread. **Play everything** isn't a list like the others: there the genres take turns.

About 7 of 10 songs in a game are from 1995 on (`RECENT_FROM`, `RECENT_SHARE` and `RECENT_TURNS`). By genre it is
fewer when few of the chosen years are that recent, and more when most are.

## Fun facts

When a song is revealed, a short fun fact appears under the card.

404 songs, mostly in Classic hits and the soundtrack decks, have facts written for them in
`src/data/facts.ts`. They need no network, so they appear right away. To add one, append
`[title, artist, fact]` to one of its lists; `facts.test.ts` checks that the title and artist
match a song. Leave a song out rather than add a fact you aren't sure of. Every written fact
also has a Swedish version in `src/data/facts.sv.ts`, shown when the game is in Swedish;
`facts.test.ts` fails if one is missing, so add both.

Every other song gets a few lines from Wikipedia in the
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
  shown the 2008 remake. Most works in the decks get one; the rest (shows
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
Texts about teams also have a version for everyone for themselves in `src/i18n/solo.ts`, in both languages; the same test finds any that are missing.

## Moving background

Something slow moves behind every page: a lava lamp, northern lights, a disco ball, an equalizer, a starry sky,
fireworks, spinning records, a neon city, confetti or bubbles (`src/components/backdrop/`). Each device picks its own, or **Off**: at the bottom of the page, and
for the host behind the ⚙️ gear during a game. Until then it follows the music: each ready-made
list and genre can bring its own (`music.ts`), also to the phones. A mix brings one only if all its lists
share it; otherwise `DEFAULT_BACKDROP` in `choice.ts` shows, one for the TV screen and one for phones and
computers. It stands still for those who have asked their device for less motion. The New Year quiz has its own sky instead.

## Screen sizes

The layout adapts to the screen (`src/styles.css`, "Screen sizes"):

| Screen | Layout |
| --- | --- |
| Phones, upright | One column. Pick a gap on the timeline and **Lock in guess** shows up beside it. |
| Phones on their side, upright tablets | Two columns: the turn and the play button stay put on the left, the timeline scrolls on the right. Short landscape screens get tighter spacing. |
| Computers and other wide windows (1000px+ wide, 560px+ tall) | The timeline is a row, oldest on the left, with big years and pictures; the turn is above it, and **Lock in guess** shows up under the gap you pick. The cards share the width, so all of them fit, and go on to a second row in narrow windows. **Name that song** keeps two columns for its buzzer. Setup shows its choices side by side. |

Text scales with the screen width, buttons are at least 44px tall for fingers, and
on phones with a notch or gesture bar the content stays inside the safe area.

### On the home screen

The game is a Progressive Web App: `public/manifest.webmanifest`, icons in `public/icons/` and a
service worker (`public/sw.js`) that keeps the game's own files (never Spotify), so it also opens
offline. On Android, Chrome's **Add to Home screen / Install app** gives a full-screen app with its
own icon. A Google Play app is on hold: see [issue #85](https://github.com/Dybecks/the-musicquiz/issues/85).

### What loads when

The first page (host or join) loads alone, about 140 kB. The setup screens, the song catalogue and the
written fun facts follow in the background, and a phone that joins a game skips them. So nothing the
first page or `Remote.tsx` uses may import `src/data/catalog.ts` or `src/data/facts.ts` directly: use
`import()`, as `src/spotify/listening.ts` does. The build gives the catalogue a file of its own and
tells the service worker which files to keep (`vite.config.ts`).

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

- `src/game/engine.ts`: the rules as pure functions (deal, place, reveal, next turn, win, game modes).
- `src/components/`: the first page, setup, the game (`Game.tsx`), the phones (`Remote.tsx`) and the timeline.
- `src/multiplayer/`: the shared game: votes and messages (`protocol.ts`), connections and the host's room.
- `src/spotify/`: login, Web API calls, playback and songs from playlists.
- `src/youtube/`: YouTube playlists, playback and music videos.
- `src/data/`: the song catalogue, the ready-made decks and the written fun facts.
- `src/facts/`: fun facts and pictures from Wikipedia.
- `src/i18n/`: the English and Swedish texts (see [Languages](#languages)).
- `scripts/`: fills the song catalogue; run by hand (see [docs/song-catalogue.md](docs/song-catalogue.md)).
