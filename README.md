# Dungeon Team Manager

### Running a living floor

New floors have an optional mechanism at the entrance. On an existing save, use **Dungeon → Direct this floor** to place one in your current room. The DM sees the patrol's coordinates and the solution. Players see distance cues. Patrols move one corridor every two steps and follow the party once they catch up. Only the DM starts a fight. Shops, camps, supply rooms and springs stay safe.

- Slip past before touching a switch to lose the patrol. Force the mechanism to reveal rooms within two steps and attract the patrol. Solve the sequence to get the same map and surprise the patrol. A mistake resets the sequence and attracts pursuit.
- **Create an encounter** in World, Dungeon or battle setup stages a separate fight. Pick a leader, rank, group size, opening, terrain and optional tripwire. The DM judges the story objective. Use **Improvise a challenge** for a risky disarm and **Disarm tripwire** to accept it. Ordinary combat victory and loot rules still apply.
- **Battlefield** lets the active hero spend each feature once per party. Cover absorbs up to four damage on each hero's next hit. The brazier sets sun. Save the pillar to interrupt an attack warning or last stand. At 15% HP or less, a surviving boss can charge for one attack and add six damage per hero hit on its following attack.
- The DM can pause or dismiss pursuit, bypass puzzles, lock or reset terrain, suppress last stands and disable the victory scene. **Replay finish for party** repeats the visual without resolving the attack again.

### Reviewing gameplay changes

Keep shared decisions in game state and render animation from the recorded result. Exercise ownership, duplicate actions, stale state and old saves in tests. Check keyboard and narrow-screen layouts, reduced motion and offline reloads. Use isolated campaign data for multiplayer tests.

The repository uses `npm run lint`, `npm test`, `npm run build` and `node scripts/multiplayer.mjs`. Review the diff and the results before merging. Compare the preview and live asset versions and check the referee health response after deployment.

### Encounter reveals and dungeon maps

Gatekeepers, bosses, Rift Lords, guardians, Colossus raids, Alphas and wild Megas have a shared opening scene. The DM chooses **Open initiative**, then **Begin battle** after the rolls. Instant speed and reduced motion show a still scene.

In **Dungeon → DM map**, choose a player or everyone, select rooms or the full floor and share. A sense check of 15–19 suggests adjacent unexplored rooms and 20+ selects the floor. The DM can adjust the suggestion. Removing a reveal preserves visits and item discoveries. Sharing controls the display for each player. The underlying floor data is synchronized to all devices.

### Campaign play

- On phones, use the three shortcuts or All sections. The character sheet keeps Moves, Bag and Ability visible. More opens the other sections.
- Compare gear in a bag or shop before equipping or buying. The preview includes both gains and losses. Dice and conditional effects are described separately.
- Look for sealed arches on new floors. Agree on an answer and let the DM enter it. Follow the new path to treasure or a secret merchant offering 20% off.
- Check World → Journal for achievements and faction standing. Pick an unlocked adventurer title on each character sheet.
- Keep the app open while a shared turn is pending. Retry now resends the pending change. If a different move wins the turn, review the updated battle before acting again.
- Instant speed and reduced motion suppress animated movement, finishing effects and weather.

### Battle animations

The supplied [Showdown GIFs](https://github.com/PokeAPI/sprites#showdown) are credited to the Smogon community via PokéAPI. The battle stage loads individual files from `public/motion` on demand. Use the original numeric filenames and back/shiny folders. The exceptions in `src/game/motion-forms.json` map special forms or select a still portrait when no matching file exists. Custom Battle GIFs override the base form. Instant speed and reduced motion disable these animations.

![Lumen Rest, the lantern-lit town where every adventure begins](reference-backgrounds/overworld-0.webp)

**A companion app for a Pokémon Mystery Dungeon–style tabletop campaign.**
The Dungeon Master runs the world, battles and loot from one screen. Each player follows along on their own phone and acts on their Pokémon's turn.

**▶ Try it: [dennis-lclema.github.io/dungeon-team-manager](https://dennis-lclema.github.io/dungeon-team-manager/)**

> *Five hundred years ago, Pokémon fled a war with the humans into the Labyrinth. Thirty years ago, the Great Calamity sealed every gate and split families apart. Now the Explorers' Guild sends its youngest graduates down to open them again.*

> **Fan project, made for fun.** Please don't sue me, Nintendo! This is a free, non-commercial companion for one private tabletop group. It isn't sold, has no ads, and makes no money. Pokémon and every related name belong to Nintendo, Game Freak and The Pokémon Company; this project isn't affiliated with or endorsed by them. If you own any of this and want it taken down, open an issue and it will be.

---

## Features

**For players**
- 📱 A **Play** screen that shows what's happening right now, and buzzes when it's your turn
- 🎲 **Hit and miss popups** with the roll, the damage and type effectiveness, on every screen at once
- 🎯 **Roll your own dice**: type your d20 and damage roll, and the app adds your bonuses
- 🎲 **Rolled stats**: six scores are rolled when a Pokémon is made (4d6, drop the lowest); its player places them once and they lock for good
- 🎭 **Personality quiz**: 8 questions give a nature (a small stat boost) and a demeanor to roleplay. An "in character" card shows it whenever the team meets someone, and the DM rewards good roleplay with Inspiration
- 🧬 Character sheets with moves, PP, a 3-branch skill tree, held items, evolution and Mega Trials
- ✨ **Preset abilities** that work in battle (Sturdy, Flash Fire, Prankster…), plus an **ability maker**: pick what your own ability does (a status, a heal, a power-up or a shield), the DM approves it, and you trigger it with one tap in battle

**For the Dungeon Master**
- 🗺️ **9 overworld layers** and a **40-floor Labyrinth**, with a Shadow Gatekeeper every 5 floors
- ⚔️ Turn-based battles with initiative, ambushes, Shadow Pokémon and purification
- 🌫️ **Creative moments**: turn a clever idea (Fire on Water makes a Steam Fog) into a field effect for a few rounds
- 🔥 **Status conditions**: burn, poison, paralysis, sleep, freeze and confusion run automatically each turn
- 🎲 **Everything rolls itself**: every status move (stat changes, heals, Protect, cures and the rest), status chances on attacks (Ember's burn), saves and assists need no bookkeeping
- 🚪 **Start-up screens**: players wait until the DM gives them a Pokémon, then finish its stat roll (the app's dice or their own) and personality quiz before the app opens
- 📖 **Every move explained** in plain words, and learned automatically at the level it unlocks
- 🥋 **Moves that play differently**: Quick Attack is a bonus action, Slash crits on 19–20, Swift never misses, Fury Swipes hits 2–5 times, Take Down has recoil, Absorb drains, Bite can flinch, Hyper Beam costs a turn. All read from each move's own text
- 👆 **Tap to target**: tap a Pokémon in the battle scene, which fits six a side on a phone
- 🎬 **Battle scene**: a d20 tumbles and lands for every roll, attacks fly across the scene, damage numbers float up, and built-in sound effects play (🔔 in the top bar turns them off)
- 🎯 **Real dice, if a player wants them**: a player ticks "I'll roll my own dice" before picking a move (or the DM turns it on for everyone), rolls at the table, and the DM types the numbers in. Works for attacks, Purify and ability checks
- 👥 **A travelling team of 6**: a player can run several Pokémon, each on its own turn. Extras wait in the Safe Zone and are swapped in there
- 🤸 **Stunts**: a player describes anything their Pokémon tries, the app suggests the ability, the DM approves and sets how hard it is, then the player taps Roll. Every pending effect (advantage on the next attack, a block, a lost turn) shows as a label on the Pokémon
- 🌳 **Write your own skill-tree entries**: a player rewrites an entry and picks a bonus (+1 to hit, +4 max HP…); once the DM approves it, the app applies it
- ⚔️🛡️ **Weapons and armor** in their own slots, alongside a held item
- 🥊 A one-tap **graduation spar** against the rival team, each rival hunting the player it chose
- 📖 **Glossary**: everyone the team has met, with their type and the DM's notes on what happened. The DM can add new characters from the app
- 🗂️ **Four logs**: adventure (meetings and decisions), battle, rolls and items, each in its own fold-out
- 🎲 **Dice bag** in the corner of every screen: d4 to d100, up to 10 at once. Every roll lands in the shared roll log and alerts the DM
- 📜 **Previously on…**: a recap of last session's highlights, shown on everyone's screen
- 🎲 **Ability checks** (STR, DEX, CON, INT, WIS, CHA) from the sheet, and **status moves that resolve themselves** with a save against the DC
- ↩ **Undo** for the DM, and **automatic backups** of the whole game on the DM's device (last 3 days)
- 📱 **Installs like an app**: on a phone, open the site and choose *Add to Home Screen* (iPhone: Share menu; Android: ⋮ menu)
- 🛒 **Shops on demand**: the DM opens any kind of shop anywhere (berry stand, weaponsmith, TM seller, traveling merchant…), sets any discount, and adds an item the players ask for
- 🧭 **The DM's call**: roll for what the team finds in a wild area, or choose it
- ❓ **Short screens**: help text stays hidden until someone taps **?** in the top bar
- 💰 Loot rolls with suggestions for who should get each item, shops, **Charisma haggling** and quests
- 🧑‍🤝‍🧑 A story cast: village guildmasters, a rival team, a medical corps, and a mysterious trickster. Players see characters once they've met them, and a friendship meter changes prices and help
- 🖼️ Underground vector scenes for every layer, Labyrinth descent and Red Rift, plus pixel sprites for 1,200+ Pokémon
- 🎵 Scene-based music: drop MP3s in `public/music/` (see the README there). The soundtrack will be added last
- 🌱 **Farming**: own a Garden Hoe to unlock the team farm, plant berries from storage, and harvest them after long rests

---

## Play it

| Where | Shared team? | Best for |
|---|---|---|
| **Claude link** | ✅ Everyone shares one live team | Groups where everyone has a Claude account |
| **GitHub Pages** | ✅ Everyone with the same **game code** shares one live team (through Firebase) | Anyone with a browser |

**Joining a game on GitHub Pages:** tap the DM's **invite link** (Admin → Invite players → Copy invite link), or open the site and type the **game code** in the *Join your game* box. Then log in. Codes are 8–40 letters, numbers or dashes. Anyone with the site and the code can join, so keep the code within your group. Without a code, the team stays on that one device.

The shared database is Google Firebase (project settings in `src/game/firebase.ts`, access rules in `firestore.rules`).

Log in with your name. The default password is your name in lowercase (for example `luis`), until you change it.

---

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app at http://localhost:5173 |
| `npm test` | Runs the rules tests (battles, abilities, haggling, field effects…) |
| `npm run lint` | Checks the code |
| `npm run build` | Builds the site into `dist/` |
| `node scripts/fetch-sprites.mjs` | Re-downloads the pixel sprites from PokéAPI |

## Host it on GitHub Pages

1. Push this folder to the `main` branch of a GitHub repository.
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Every push to `main` lints, tests, builds and deploys the site automatically.
   It appears at `https://<your-username>.github.io/<repository-name>/`.

---

## For the DM

- [STORY.md](STORY.md): the world, the cast and Chapter 1, beat by beat ⚠️ *spoilers*
- [LABYRINTH.md](LABYRINTH.md): lore for each of the 8 Labyrinth descents
- [BACKGROUNDS.md](BACKGROUNDS.md): what each battle background shows, and the file names

## How the code is organised

```
src/
  game/        rules engine, battles, world and dungeon, story cast, save and sync (no React)
  components/  shared pieces: avatars, popups, shop, music player
  views/       one file per tab (Team, World, Dungeon, Battle, DM tools…)
public/
  motion/      battle GIFs
  music/       background music slots (MP3)
  dex.json, dexinfo.json, sprites.json   Pokédex data and pixel sprites
```

Built with React, TypeScript and Vite. Every change to the game goes through `update()` in `src/game/store.ts`.

---

## Credits

- Underground scenery uses [Crystal cluster](https://game-icons.net/1x1/lorc/crystal-cluster.html) by Lorc, scaled and recolored under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). See [battle art notes](BACKGROUNDS.md).

- Pokémon data and pixel sprites from [PokéAPI](https://pokeapi.co).
- Pokémon and all related names are © Nintendo, Game Freak and The Pokémon Company. This is a free, non-commercial fan project for a private tabletop group, not affiliated with or endorsed by them.
