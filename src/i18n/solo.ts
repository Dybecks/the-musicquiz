import type { Messages } from './en';

/**
 * Everyone for themselves: the texts that otherwise speak of teams (or, in Swedish,
 * to several people), here for single players. They take the place of the ones in
 * en.ts and sv.ts with the same name while such a game is on (`useSoloTexts` in
 * index.ts). A new text about teams needs a version here, in both languages:
 * i18n.test.ts looks for any left.
 */
export type SoloMessages = { [Group in keyof Messages]?: Partial<Messages[Group]> };

export const soloEn: SoloMessages = {
  setup: {
    hostDetail: 'Run the game on this screen. You pick the music and the game mode, and the others can join from their phones.',
    sameAsLastDetail: (what, n) => `${what} · ${n} songs. Straight to players and game mode.`,
    addPlayer: 'Nobody is playing yet. Let someone join on a phone, or add a player.',
    ready: (mode, players) => `${mode} · ${players} ${players === 1 ? 'player' : 'players'}`,
    addPlayerButton: '+ Add a player without a phone',
  },
  game: {
    hintPhones: 'The player answers on their phone. Tap a spot here to decide for them.',
    allWin: '🏆 It’s a tie: everybody won!',
    playAgainHint: 'Same music, players and code. You can change anything before you start.',
    teamLocked: (locked, total) => `Locked in: ${locked} of ${total}`,
    hintVote: 'Tap where the song belongs, then lock in your guess.',
  },
  modes: {
    stealDetail: 'Place a song wrong and the next player can steal it by placing it right on their own timeline. Then they play their own turn.',
    powerupsDetail:
      'A right placement earns a 🪙 coin. Spend coins on a hint, a second chance, or attacks: freeze another player or grab one of their cards.',
    suddenDetail: 'One wrong placement and you’re out. The last player left wins, or the first to reach the target.',
    sharedCount: (locked, total) => `🎶 ${locked} of ${total} players have locked in`,
    stealBanner: '🕵️ Steal! Place the song the previous player missed on your own timeline.',
    freezeDetail: 'Another player misses their next turn',
    grabDetail: 'Take a random card from another player',
    pickTarget: 'Which player?',
    sharedDetail:
      'Everyone places the same song, each on their own timeline. The spots stay hidden until all have locked in, and everyone who’s right gets the card.',
    sharedBanner: (locked, total) => `🎶 Same song for everyone: ${locked} of ${total} locked in. The spots stay hidden until everyone has.`,
    sharedAllRight: '🎶 Everybody got it right!',
    sharedSomeRight: (right, total) => `🎶 ${right} of ${total} players got it right.`,
    sharedDecide: 'Lock in the guess',
    sharedConfirmPass: (player) => `Go on without ${player}? They miss this song.`,
    sharedPassedYou: 'The host didn’t wait for you on this song. You’re back in on the next one.',
    sharedWaitTurn: (player) => `${player} is placing the song. You get your turn before the reveal.`,
    orderAtOnceDetail: 'The players place the song at the same time and lock in when they are ready.',
    orderTurnsDetail: 'The players place the song one after another. A new player starts each song.',
    cardSameDetail: 'Everyone begins with the same card on their timeline.',
    cardOwnDetail: 'Everyone begins with a card of their own.',
    sharedWaitOthers: 'You’ve locked in. The spot stays secret until everyone has.',
    buzzHostHint: 'Tap the player who called out first. Players with phones can buzz in on their own.',
    buzzedFirst: (player, by) => `🔔 ${by ?? player} buzzed in first!`,
    buzzYouBuzzed: 'You buzzed in first! Say the answer out loud while the others judge it.',
    buzzKnown: 'Songs the players knew',
    buzzShowAll: 'Show every player (as host)',
    buzzOnlyMine: 'Only me',
  },
  sound: {
    confirmSkip: 'This song can’t be played from there, so it will be skipped, and what the players have answered so far is lost. Switch anyway?',
  },
  tv: {
    screenTvDetail: 'Made for a TV: the video and every player’s timeline, big. Everyone answers on their phones.',
    screenUsualDetail: 'For playing on this computer or phone. Players without a phone place their songs here.',
    teamWithoutPhone: (player) => `**${player}** has no phone connected.`,
  },
  share: {
    playersAndTeams: (phones) => (phones ? `Players · ${phones} phone${phones === 1 ? '' : 's'} connected` : 'Players'),
    intro:
      'Share a code so everyone can join on their own phone or computer, each as a player of their own. They can also add songs from their own Spotify if they like. The music still plays here.',
    choosingTeam: 'Not playing right now',
    tapName: 'Tap a name to remove that phone.',
  },
  remote: {
    onTeam: (player) => `You’re playing as **${player}**.`,
    voteHint: 'Tap where the song belongs, then lock in your guess.',
    otherAway: (player) => `${player} isn’t connected right now. The host can answer for them.`,
    otherVoting: (player) => `${player} is thinking. Listen along and see where they put it.`,
  },
};

export const soloSv: SoloMessages = {
  setup: {
    steps: ['Ljud', 'Musik', 'Spelare & spel'],
    hostDetail: 'Spelet körs på den här skärmen. Du väljer musik och spelläge, och de andra kan hänga på från sina mobiler.',
    sameAsLastDetail: (what, n) => `${what} · ${n} låtar. Direkt till spelare och spelläge.`,
    addPlayer: 'Ingen är med än. Låt någon gå med på mobilen, eller lägg till en spelare.',
    ready: (mode, players) => `${mode} · ${players} spelare`,
    addPlayerButton: '+ Lägg till spelare utan mobil',
  },
  game: {
    hintPhones: 'Spelaren svarar på sin mobil. Tryck på en plats här för att bestämma åt hen.',
    allWin: '🏆 Delad seger: alla vann!',
    playAgainHint: 'Samma musik, spelare och kod. Du kan ändra allt innan ni startar.',
    teamLocked: (locked, total) => `Har låst: ${locked} av ${total}`,
    hintVote: 'Tryck där låten hör hemma och lås sedan din gissning.',
    yourTimeline: 'Din tidslinje',
  },
  modes: {
    short: {
      classic: 'Placera låtar på din tidslinje',
      shared: 'Alla placerar varje låt',
      bonus: 'Svara på en fråga också',
      decades: 'Gissa årtiondet också',
      betting: 'Satsa på hur säker du är',
      steal: 'Ta låtar som andra missar',
      powerups: 'Köp ledtrådar och attacker',
      sudden: 'Ett fel och du är ute',
      buzz: 'Först att säga artist och titel',
      intro: 'Hör bara 2 sekunder',
      speed: '30 sekunder per låt',
    },
    split: 'Rösterna är delade. Välj en plats och ett svar och lås igen.',
    stealDetail: 'Placerar någon fel får nästa spelare chansen att stjäla låten genom att placera den rätt på sin egen tidslinje. Sedan kommer spelarens vanliga tur.',
    powerupsDetail:
      'Rätt placering ger ett 🪙 mynt. Spendera mynten på en ledtråd, en andra chans eller attacker: frys en annan spelare eller sno ett av hens kort.',
    suddenDetail: 'Ett fel och du åker ut. Sista spelaren kvar vinner, eller den som först når målet.',
    sharedCount: (locked, total) => `🎶 ${locked} av ${total} spelare har låst`,
    stealBanner: '🕵️ Stöld! Placera låten som förra spelaren missade på din egen tidslinje.',
    stolen: '🕵️ Stulen! Kortet är ditt.',
    coinEarned: (player) => `${player ?? 'Du'} får ett 🪙 mynt.`,
    powersTitle: (n) => `Power-ups · du har ${n} 🪙`,
    retryDetail: 'Ett försök till om du missar',
    freezeDetail: 'En annan spelare står över nästa tur',
    grabDetail: 'Ta ett slumpat kort från en annan spelare',
    pickTarget: 'Vilken spelare?',
    bettingDetail: 'Satsa 0 till 3 ⭐ på hur säker du är innan du låser. Rätt placering vinner insatsen, fel förlorar den.',
    speedDetail: '30 sekunder att låsa från att låten börjar. Tar tiden slut förlorar du turen; rätt med halva tiden kvar ger en ⭐.',
    betTitle: 'Din insats',
    starsWon: (n, player) => `${player ?? 'Du'} vinner ${n} ⭐.`,
    starsLost: (n, player) => `${player ?? 'Du'} förlorar ${n} ⭐.`,
    sharedDetail:
      'Alla placerar samma låt, var och en på sin egen tidslinje. Ingen ser de andras placering förrän alla har låst, och alla som har rätt får kortet.',
    sharedBanner: (locked, total) => `🎶 Samma låt för alla: ${locked} av ${total} har låst. Placeringarna syns först när alla är klara.`,
    ownRight: 'Du hade rätt!',
    ownWrong: 'Du hade fel',
    ownNoAnswer: 'Du svarade inte',
    ownCard: 'Kortet är ditt.',
    ownPoint: 'En poäng till dig.',
    ownGuessed: (span) => `Du trodde ${span}.`,
    sharedAllRight: '🎶 Alla hade rätt!',
    sharedSomeRight: (right, total) => `🎶 ${right} av ${total} spelare hade rätt.`,
    sharedDecide: 'Lås gissningen',
    sharedConfirmPass: (player) => `Gå vidare utan ${player}? Hen missar den här låten.`,
    sharedPassedYou: 'Värden väntade inte på dig den här gången. Du är med igen på nästa låt.',
    sharedWaitTurn: (player) => `${player} placerar låten. Du får din tur innan svaret visas.`,
    orderTitle: 'När spelarna placerar',
    orderAtOnceDetail: 'Spelarna placerar låten samtidigt och låser när de är klara.',
    orderTurnsDetail: 'Spelarna placerar låten en i taget. En ny spelare börjar för varje låt.',
    cardSameDetail: 'Alla börjar med samma kort på tidslinjen.',
    cardOwnDetail: 'Var och en börjar med ett eget kort.',
    sharedWaitOthers: 'Du har låst. Placeringen hålls hemlig tills alla är klara.',
    buzzHostHint: 'Tryck på spelaren som ropade först. Den som har mobilen med kan buzza själv.',
    buzzedFirst: (player, by) => `🔔 ${by ?? player} buzzade först!`,
    buzzYouBuzzed: 'Du buzzade först! Säg svaret högt medan de andra bedömer det.',
    buzzKnown: 'Låtarna spelarna kunde',
    buzzShowAll: 'Visa alla spelare (som värd)',
    buzzOnlyMine: 'Bara jag',
  },
  sound: {
    confirmSkip: 'Den här låten går inte att spela därifrån, så den hoppas över och det spelarna hunnit svara försvinner. Byta ändå?',
  },
  tv: {
    screenTvDetail: 'Gjort för en tv: videon och alla spelares tidslinjer i stort format. Alla svarar på mobilen.',
    screenUsualDetail: 'För att spela på den här datorn eller mobilen. Spelare utan mobil placerar sina låtar här.',
    teamWithoutPhone: (player) => `**${player}** har ingen mobil ansluten.`,
  },
  share: {
    playersAndTeams: (phones) => (phones ? `Spelare · ${phones} ${phones === 1 ? 'mobil ansluten' : 'mobiler anslutna'}` : 'Spelare'),
    intro:
      'Dela en kod så att alla kan gå med på sin egen mobil eller dator, var och en som egen spelare. De kan också lägga till låtar från sitt eget Spotify om de vill. Musiken spelas fortfarande här.',
    choosingTeam: 'Inte med just nu',
    tapName: 'Tryck på ett namn för att ta bort den mobilen.',
  },
  remote: {
    onTeam: (player) => `Du spelar som **${player}**.`,
    voteHint: 'Tryck där låten hör hemma och lås sedan din gissning.',
    otherAway: (player) => `${player} är inte ansluten just nu. Värden kan svara åt hen.`,
    otherVoting: (player) => `${player} funderar. Lyssna med och se var låten hamnar.`,
    yourTurn: 'Din tur!',
    you1st: 'Du vann!',
    youPlaced: (place, players) => `Du kom ${place}:${/(^|[^1])[12]$/.test(String(place)) ? 'a' : 'e'} av ${players}`,
    yourTeamTag: 'du',
  },
};
