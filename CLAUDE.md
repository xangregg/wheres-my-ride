# Where's My Ride?

A color-matching parking puzzle game for the browser, made to share with friends and played mostly on a Mac. Xan (the owner) sets the direction. `README.md` has the file layout, and how to run it. This file has the reasons behind the design and the parts of the code that are easy to break.

## Working on it

- Plain HTML, CSS and JavaScript as classic scripts. No framework, bundler or TypeScript. The game must still open straight from `index.html`.
- Keep `rules.js` free of drawing and DOM code, so that Node can test it.
- `npm test` (seconds): run after any change to `rules.js`.
- `npm run test:play` (half a minute, needs `npm install` once): run after any change to `ui.js` or `index.html`.
- `npm run test:browser` (about eight minutes, needs `npm install` once): run after any change to driving, bays, roads or boarding in `ui.js`.
- Look at visual changes in a browser at about 1000 px and 700 px wide, on a phone both upright and on its side, and in light and dark mode.
- To try a level, set `n` and `max` in the `loading-zone-1` local storage entry, set `game` to `null`, and reload.

## Taste

- Less is more. When something looks busy, remove it instead of restyling it.
- Bird's-eye view: things on the ground look painted on, not standing up.
- No ads, no timers, no nagging. The game should fill the window, though it should still work on phone screens.
- Text in the game is short and plain. The player is "the dispatcher" ("starter" is the real job title, but too obscure).

## Decisions, and what was tried first

| Now | Before, and why it changed |
|---|---|
| Color alone identifies vehicles and riders | A symbol for each color was distracting, and basic symbols carry their own meanings. Instead, blue and purple differ in lightness, for red-green color blindness; check that when changing a color |
| Vans and buses have only a windshield, and one, two or three direction arrows tell the sizes apart (`HEADS`). Glass is a darker shade of the vehicle's own color (`TINT`), and the roof is only a line, so that nearly all of a vehicle is its pure color | Side windows were nearly black: they looked like tires, and competed with the arrow. Pale blue ones made the lot busier, and slate looked muddy on green and blue. Tinted ones, one per rider, ran into the seats when tall enough to look like windows. Arrows spread along the whole vehicle looked unrelated |
| The Gridlock box sits above the lot and ignores the first half second | In the middle, it hid the lot while asking for a decision, and stray clicks could spend coins |
| Sizes 1x2, 1x2.5 and 1x3 with 4, 6 and 8 seats | 1x2, 1x3 and 1x4 packed less interestingly and needed bigger bays |
| Angled bays at full vehicle size | Vehicles used to shrink to fit; parallel bays would be wider than the lot |
| Everything above the lot is as short as traffic allows (`WIDE`, `AVE`, `ROAD`) | It makes the lot about 8% bigger on a desktop. For the same reason, the board is only as wide as the loading spaces need (560), so it shrinks later in a narrow window. In tests, a road a few px narrower, or spaces at 38 or 32 degrees instead of 45, made vehicles hit their neighbors when turning in |
| A deck in use blocks any way out that goes under it (`deckGap`), even if nothing is there | Vehicles used to drive out under a deck when the way was clear, but the player can't see that, and has to assume it isn't. Driving out from under a deck is fine, and so is clipping its corner by less than `CLIP` |
| Decks hide what is under them | Hidden information, like stacked tiles in Shanghai. It takes away certainty on purpose; power-ups are the answer to it |
| A restart is free and puts everything back, coins and power-ups too (`save.start`) | It cost 10 coins with no refund, so that players couldn't use power-ups and then restart for free, and a game could end for want of 10 coins. Now it is another try at the puzzle, not a tool. What the first try revealed is no advantage worth guarding: anyone can replay a venue. Gridlock no longer ends a game; the player does |
| The high scores count restarts, and an attempt is spoiled for Smooth operator | A level can be reached by patience now, so the list shows how |
| The difficulty filter of the high scores is a menu beside the title, and Next game has a heading of the same size | It was a row of buttons just like the one that sets the next game's difficulty, and Xan clicked the wrong one. The dialog does two jobs, so they should look like equals. The list always has room for five scores (fewer in a short window) and scrolls past that: a longer one crowded out the next game, and the box changed size with the filter |
| When a level is won, everyone from its line marches around the box in rings (`parade`), in the order they stood | The empty lot behind the box looked stark. It stands still for people who prefer less motion, and hides the lot, which already holds the level again |
| A new high score, or best on a difficulty, is a message in the center for a few seconds (`newBest`) | It replaced the heading, and a longer one pushed the buttons beside it to another row |
| Stats (`stats`) count a game when it is listed in the high scores, and power-ups and paid spaces when a level is over (`countUses`). The page says since when | They are kept apart from the high scores, which drop the lowest games, so averages from those would be too high. Riders are only a total, because their average and best say much the same as the levels do. A restart gives back what was paid for, so those uses don't count. Opening the page keeps what was typed for the next game |
| Share copies the finished game as text, with a few emoji and a link (`result`) | Friends had no easy way to compare. It needs no server, and always gives the public address, because the page may be open from a file. There is a dot for each color of rider served, so a longer game shows more, up to all 7 at level 7. Pink is a blossom, because there is no pink circle and the pink heart is missing on older phones |
| No undo | It removed the tension |
| No bonuses for skipping power-ups or restarts | You already pay for power-ups, and the high scores count restarts |
| Same pay on every difficulty: 20 + 2 x level, up to level 15 | A multiplier made Hard easier. Difficulties differ in spaces and starting coins only |
| Achievements that nearly every game earns pay little, and two count only from level 4 (`COUNTS_FROM`) | Smooth operator was easiest on the gentle first levels, and Opening day (finish a level) was free money, so it was removed. Room to spare (win without filling every space) was removed too: on Hard it was impossible at most venues from level 4 on |
| Room to maneuver counts a valet move only when another vehicle later drives or rolls where the moved one would still be in the way (`madeRoom`). It takes 3 in a level (`ROOM`) and pays 50, less than the moves cost | Any 3 moves would just be a purchase. Rolling back and forth counts once. 5 was the first idea, but 5 moves cost at least 150 coins, and 3 cost 75. In simulations, a player aiming for 3 could do it and still win on about 9 in 10 levels on Medium and 2 in 3 on Hard (5: 3 in 4, and 1 in 3) |
| Rainy day fund takes 400 coins (`BANK`) | At 1,000, Xan never came close: on Medium, the start and the level pay add up to only 360 by level 10, and achievements to perhaps 200 more. 400 leaves room for a few power-ups on the way |
| Convoy takes 4 vehicles leaving on one move (`CONVOY`) | In simulations, a careful player who wasn't trying sent off 3 at once on nearly every level from 4 on, and 4 on about a third of them. 5 is impossible on Hard without a paid space |
| Clearing both decks first earns Instant gratification as well as Elevated priorities | Going back and forth between the decks earned only the harder one, which looked like a bug |
| Delayed gratification comes when the last vehicle that can leave from the ground does (`decksOnly`) | It came when the deck was empty, but sending that vehicle is the real decision; clearing the deck is all that is left to do. In simulations both are met in nearly the same games |
| Leap of faith needs one free space left and no other match that can go (`isRescue`), without Peek or a restart of that level (`save.again`) | Clearing a deck and finding a match happened by itself on about half of the levels with a deck in simulations, and on a third when it was the only match. With one space left it is about 1 in 40 on Medium and 1 in 12 on Hard (rough: few cases). Peek or an earlier try shows what is there. Its message waits for the deck to lift, so as not to give it away. A match that was partly or wholly in sight counts too, if its way out went under the deck: Xan met one, and couldn't know that the way was clear |
| Every achievement pays only when the level is won (`s.feats`, `feat`) | They paid at once, so you could grab one on a level you didn't mean to win, and a restart would have had to take it back |
| Make a hole takes 2 vehicles cleared out of the way of a match (`HOLE`, `dugOut`), directly or in a chain, when no match was free as that rider came to the front | In simulations, a careful player who wasn't trying cleared one on about two thirds of the levels from 4 on, and 2 on 13% on Medium (Hard: too few wins to say). 3 directly in the way never came up. A valet move or an airlift of a blocker counts, but not an airlift of the match itself, which clears nothing. Changing colors starts it over |
| Thinking ahead counts a call as early only if a match for the front was free (`isEarly`) | It hints to novices that matching the front isn't the only way to play. In simulations, simpler definitions (empty vehicles waiting, one call that boards many colors) mostly rewarded luck |
| Scores rank by level, then fewest restarts, then riders. Coins aren't listed | They don't show progress, and ranking by them punished using power-ups. Players are expected to spend everything |
| Levels only move forward | Replaying a finished level had no purpose |
| Levels grow twice as fast as they first did (`RAMP`) | In simulations, a good player hardly ever lost before level 10. Now trouble starts around level 5, and levels 1 to 3 are still gentle |
| Paid spaces open at level 2 (`PAID_FROM`), and power-ups appear between levels 3 and 7 (`UNLOCK`). They stay once any finished game has reached them | All of them showed at the start, which was a lot for a new player to take in |
| Valet moves a vehicle up or back within the lot | An idea that replaced Hint: it lets the player rearrange the lot instead of bending the rules |
| Valet goes as far as the hover path shows, and may stop a hair from a neighbor (`SLIDE_GAP`) | It kept the clearance of a fresh lot, so it stopped short of slanted neighbors in about 1 direction in 9, for no reason the player could see |
| Prices follow how often a power-up saves a just-lost game, and how much skill that takes | In simulations the pop-up space (now the paid spaces) saved 94% with no skill, so it went up to 50. Airlift (82%), swap (72%) and Valet (38%) need the right vehicle, so they went down. These were set while a restart cost 10. Now that it is free, they decide only how often a player can rescue an attempt. Waiting area then went from 40 to 60: it saved about as many attempts as Color shuffle (also 60 then), takes no skill, and is the only power-up that still helps once the free spaces are full, so Xan leaned on it and still had coins to spare. At 40, the pay for a level covered one every time from level 10 on. Color swap then went from 40 to 50, the same as Airlift: when a swap saves an attempt, Airlift would have too 82% of the time (70% the other way around), so the cheaper one was always the choice. Now the position decides. Color shuffle went from 60 to 90, nearly two levels' pay: with two spaces left it saved 35% of lost attempts, against 19% for swap or Airlift, and takes no skill. A completely random shuffle saved only 9%, too few to be worth buying. If it is still a crutch at 90, the next step is to remove it |
| Waiting area, Color swap and Airlift all start at 50 and rise by 10 per use, each on its own, until the next level (`RISE`, `uses`). Valet starts at 20 and rises by 5 the same way | At 60, 50 and 50, Xan used only Airlift, because a swap takes more clicks. One price to start with is simple, and the rise is a reason to vary. In simulations it halved repeats within a level for a player who watches prices; a rise of 20 did no better. Starting at 40 or 45 changed little, except that 45 undercuts the paid space (50). It lasts only one level, so that no one saves a power-up for fear of the price. A rise of 5 that lasted the whole game was tried in simulations before, and hardly changed which ones were used |
| No hints | A 10-coin Hint showed one winning move. By the time you wanted it, the level was usually lost already |
| Six spaces on every board, and the ones that aren't free cost 50 (and 75 on Hard) per vehicle (`SPACE_PRICE`) | A permanent extra space was removed; it bought an easier level. Then came a pop-up space, bought for 50 and closed after one use, but the layout shifted, and it tempted players to fill it with a bus to get their money's worth. In simulations a flat 50 plays the same as the pop-up did on Medium, and a bit easier on Hard for good players, because two can be in use. Prices by size made small vehicles the obvious choice, and a fee per move would be a ticking meter |
| Reverse backs a blocked vehicle out of the lot, for 30 and rising by 10 (`backwards`, `canBack`, `reverseOut`). It opens at level 6 | Xan's idea, first at 50. In simulations only 17% of blocked vehicles have a clear way behind them (Airlift: 84%), and it saved about 10% of lost attempts, nearly all of which Airlift would have saved too, so at the same price Airlift was always the choice. At 30 it is a bargain for a player who spots the right vehicle. It pays no Make a hole, like Airlift, but the room a valet made for it counts |
| A paid space takes a second click on the same vehicle, not within half a second (`confirmed`) | A click on a vehicle was always free before, and fast players click far ahead |
| Blocked vehicles show only the contact edge on hover | Highlighting the whole blocker lit up vehicles the pointer wasn't on |
| The van marker shows the next color that needs a ride | It can differ from the rider standing on it, because it follows the rules, not the animation. That is intended, for fast players |
| Messages are pills in the bottom-left corner | A line below the board took space and was easy to miss. There is no message for an ordinary blocked vehicle: the bump and flash say it |
| Every third level from 6 is a special night (`NIGHTS`): all buses, all slanted, or one big deck | Nothing new happened after level 10. These reuse existing parts, so there are no new rules to learn. They began at 12, where levels stopped growing, but with `RAMP` at 2 that is level 7, and in simulations a good player reached 12 without a restart only 14% of the time on Medium. Level 6 had nothing new, and no deck, so it stays a breather |
| Phones get their own layout (`SMALL_SCREEN`): full-width board, messages in the road, and small power-up buttons instead of the full ones. Upright, everything else is in a "..." menu, and nothing scrolls | Messages covered the lot. The full buttons were below the small ones and took half the page. A small button that spends coins at once takes two taps, because a picture alone doesn't say what it does, and one that is off still explains itself when tapped. On its side, a phone has room beside the board, so there is no menu |
| On touch screens, holding a vehicle (`HOLD`) shows what hovering shows, and lifting the finger sends nothing. The first tap on a blocked vehicle says so, once (`save.looked`) | A path showed only after tapping a blocked vehicle (the tap focuses it, and that still works), so there was no way to look without risking a move |
| On an upright phone, the lot is turned a quarter if that draws everything bigger (`setLevel`, `R.turn`). The curb stays on top | The board with its curb is nearly square (636 x 609), so turning all of it gains 4%. Turning only the lot gains 6% on a 390 x 664 screen and 14% on a taller one |
| A tall phone gets a narrower board (`NARROW`): loading spaces at 75 degrees instead of 45, and a third row for the line | At 45 degrees, six spaces need a board 560 wide, while a turned lot needs only 396. On a 393 x 852 screen this makes vehicles about 25% bigger. It is deeper, so a shorter screen, like Safari with its bars showing (393 x 659), keeps the usual one. The third row keeps as many riders in sight |
| Both scripts start with `'use strict'` | Without it, Safari 17.0 loses the variables that functions in the outer block use, and shows no board. Keep the block, too: it keeps names out of the global scope |
| Sounds are made in `sound.js`, with an engine for each vehicle size, and are off at first | They were plain beeps. Xan plays without sound, but some friends like it. No files to load, so the game still opens straight from `index.html` |
| Venue names decide the levels | Friends can compare by playing the same venue. The Daily button fills in a name made from the date, so they don't have to agree on one |

Color shuffle always leaves a winnable position. It trades colors only within a size, or the seats for a color would no longer match its riders, and it refuses only after trying every single trade. Airlift, reverse, color swap, valet and waiting area do not promise that. A valet move is refused only if it would lock vehicles in a ring, because then the lot could never empty.

## How it works

**State.** `flat` is the level as it was made. `level` is what is drawn and played: `flat` with any valet moves (`R.place`), and turned on some phones (`R.turn`). It is made again after a valet move or when the phone is turned (`arrange`). `at` records where the valet put vehicles, always as if the lot had not been turned, and is saved with the game. `s` is the state of play: `out` (sent vehicles), `colors`, `bays`, `q` (next rider) and `aside`. A bay is `null` when empty and `{v, n}` when occupied. The first `level.bays` are free to use, and the `level.paid` after them cost coins. `R.stuck` means no free space is left; the solver and the shuffle never count on paid ones. Whether the player can go on is `jammed` in `ui.js`, because it depends on coins: anything that spends coins without redrawing has to call `catchUp`.

**Rules first, animation second.** A click calls `R.send`, which settles everything at once and returns a log. `ui.js` plays the log back: `s.q` is the rules' place in line and `seen` is the place on screen. Clicks are judged by `s`, so a player can click far ahead of the animation. Don't make input wait for animation.

**Redrawing.** `render()` draws from `s` and raises `epoch`, which stops every running animation: a `tween` from an older epoch never resolves. Any code after an `await` must allow for that. The end of a level is normally noticed when the last animation finishes, so `render()` also calls `catchUp`, or a win could be lost.

**Traffic.** Each trip is a known function of time, so a vehicle starts only when its whole trip is clear of every trip under way. If it can't go all the way, it holds on a side road, but only where it blocks no vehicle sent before it. These rules prevent deadlock:
- A vehicle only ever waits for vehicles sent earlier (`n`), never later ones.
- A trip that ends in a hold is marked `stops`, and still counts as an obstacle when it ends.
- Holding places are never on the avenue, which departing vehicles need.
- A holding place has to stay clear until every trip under way is over, even trips of vehicles sent later (`holds` in `clash`). Otherwise a vehicle can pull up where another is about to pass.

A vehicle that backs out (`reverseOut`) follows a second path from the point where it changes gear. The first path has to end with both axles on a straight, and the second has to go back over it, or the vehicle jumps there.

A bus swinging out of the lot at an angle may brush a neighbor that is still parked, by up to about 15 px for a frame or two, and one turning into a bay may brush its neighbor by up to about 6 px. `route` shapes the turns to keep it that low (`EARLY_TURN`, `LOW_TURN`); the traffic test samples frames, so a layout that only just fits can pass by luck. Repeat it when changing sizes. Both are accepted, and the browser test allows for them.

**Blocking.** Overlaps thinner than `GRAZE` don't block. It was set by looking at real cases: much higher, and vehicles that clearly stick into a row stop blocking; much lower, and hairline contacts block. The hover beam is drawn at the width that has to be clear, so keep the two in step.

**Levels.** `makeLevel` builds up to 16 candidates and keeps the one closest to the target difficulty and most crowded. Difficulty is how often a careless simulated player loses. Raise `GEN` when generated levels change.

**Saves.** `boot` still converts saves from early versions. New fields need a default for saves that lack them.

## Deferred ideas

Not planned. Don't start on these or suggest them unless Xan brings them up.

- A global high scores list, only if friends ask for one. (The Share button covers comparing by message.) GitHub Pages can't store scores, so it needs a small server function and a database that the page never writes to directly. The source is public, so no key in it is secret, and a sent score proves nothing. In order of effort:
  - A list for friends, with a group code and a way for Xan to delete entries. This is the one to start with
  - A public list with rate limits and sanity checks. Believable fakes get through, and names need moderating
  - A server that replays each game's moves with `rules.js`, since the venue name decides the levels. It needs the moves recorded, a repeatable Color shuffle, the coin rules moved out of `ui.js`, and old generators kept when `GEN` goes up. Even then, a script could use the solver in `rules.js`, and restarts are only what the browser reports
- Fading riders who already have a ride, if the van marker's color confuses people
- Extra vehicles that no one needs (the reason the message says "Line cleared!", not "Lot cleared!")
