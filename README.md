# Brain Trust MTG

A private, desktop-only web table for Commander games among Joel and two friends: https://mtg.joelkoopman.com.

This README is the handoff for anyone (including a future Claude session) picking up the project. It was last brought up to date on December 18, 2026, after the third independent review.

This repo is **public**. Hosting logins, server names, where passwords are kept, and players' email addresses don't belong here. Joel has those, and Claude's memory has a pointer to them.

---

## 1. What the table does

- **2 to 4 seats.** Any seat can be a person or a computer player. Several seats may use the same deck.
- **Eight precon decks:**
  - Final Fantasy: Revival Trance, Limit Break, Counter Blitz, Scions & Spellcraft
  - Warhammer 40K: Forces of the Imperium, Necron Dynasties, The Ruinous Powers, Tyranid Swarm
- **Computer styles.** Each computer seat is Timid, Normal or Aggressive. You pick it when seating, and can change it mid-game from the ⋯ menu. All three play with the same care; they differ in how much risk they take.
- **Tips.** One private line above your hand points out things you might miss (lethal, danger next turn, a trigger, an unused ability). Turn it off from the ⋯ menu. No AI is involved.
- **"What am I missing?"** sends the board and your own hand to Claude and shows the answer only to you.
- **Life changes** float up beside the life total, and lifelink is written in the log.
- **Planechase** is optional per table. There are 45 planes, enough for 4 players.
- **Automation is on by default.** The scripted cards handle their own targets, choices and effects. With automation off, the table works as a manual tabletop, and planes put reminders on the stack instead of acting.
- **Ability icons.** Every creature shows icons for its abilities, and there is an "Icon key" legend.
- **Rules judge panel.** Anyone can ask a question, and everyone sees the question and Claude's ruling. It uses `claude-haiku-5-5`, and the API key is read from Firebase at runtime.
- **Win records and problem reports.** These are the Records and "Players & reports" tabs.

### Ground rules from Joel (keep these)

- **Desktop/laptop only.** Laptop widths from 1280 px up have been measured.
- **No chat.** The group talks in their own group chat.
- **Nothing auto-advances.**
  - Spells wait until every player clicks Continue, so the group can talk it over.
  - Small triggers with no choice in them resolve on their own in quick mode.
- **Mulligans.**
- **Undo and Rewind.** Rewind can go back to any earlier point.
- **Win tracking.** You can also declare a winner when a game doesn't finish.
- **Decks are played exactly as printed.**
- **Plain, direct wording in the UI.**

---

## 2. Where things live

| What | Where |
|---|---|
| Code | this repo, `joelkoopman/brain-trust-mtg`. `main` is what's deployed. |
| Live site | DreamHost shared hosting. It's a static site: no PHP and no server code. |
| DNS | Joel's DNS host has an A record for `mtg` pointing at the DreamHost site. |
| Database and sign-in | Firebase project `brain-trust-mtg`: Realtime Database plus Google sign-in. The web config is in `app/src/config.js`. |
| Database rules | `firebase/database.rules.json` is a copy of what's live in the Firebase console (Realtime Database → Rules), saved Dec 18, 2026. Everything is closed by default. The admin can manage the allowlist (`allowed/`, keys are emails lowercased with `.` → `,`) and `config/`. The admin and allowlisted players can use everything else. In this public copy the admin's address is written `ADMIN_EMAIL`. To restore, put Joel's personal Gmail (lowercase) in its place and paste the file into the console. If the rules are changed in the console, update this copy. |
| Judge API key | Stored in Firebase and read at runtime (`net.getSecret('anthropicKey')`). It's the key named "Brain Trust Judge" in the Claude Console's **MTG** workspace, which has a $10 monthly spending cap (set Dec 18, 2026). To replace the key, make a new one in that workspace, and have Joel paste it into Realtime Database → Data → `config/anthropicKey`. |
| Old host | Bluehost (in the TAMUGA account) still has an old copy, and `.cpanel.yml` here is left over from it. **Deploying there changes nothing live.** |

Firebase data paths:

- `games/{id}/actions`
- `games/{id}/meta` (seats, status, `botsPaused`)
- `games/{id}/presence`
- `games/{id}/ping`
- `games/{id}/judge`
- `games/{id}/undo`
- `gameIndex`, `records`, `reports`, `users`, `allowed`, `config`

---

## 3. Code layout

```
app/
  build.mjs          esbuild bundle -> app/dist (app.js, index.html, style.css, .htaccess, carddb.json)
  public/            index.html, style.css, .htaccess (the __V__ cache-busting stamp is filled in at build)
  src/
    engine.js        the rules engine: state, actions, steps, combat, stack, SBAs, mana, planes
    auto.js          automation runtime: preparing triggers/spells/abilities, targets, decisions (questions), ward
    scripts.js       per-card scripts for every card in the 8 decks, plus 45 plane scripts
    cards.js         card database access, keyword parsing, trigger detection from card text
    bot.js           the computer player (styles, casting, reactions, abilities, combat)
    able.js          what a player can do right now: castable cards, usable abilities, how they're paid (shared by table, tips, computer)
    tips.js          works out the private tips (pure rules, no UI)
    ui_tips.js       the tips line and the "What am I missing?" panel
    store.js         GameController: Firebase sync, replay, undo/rewind with checkpoints, driving the computer seats
    net.js           Firebase layer (and a local stub for ?local=1)
    main.js          lobby, table setup, records, routing
    ui_table.js      the table: phase bar, hands, battlefield, stack panel, log
    ui_dialogs.js    cast options, payment, rewind, other dialogs
    ui_auto.js       the panel for automation questions
    ui_kw.js         ability icons and the Icon key
    ui_parts.js      shared components (cards, zoom)
    ui_judge.js      rules judge panel
    ui_report.js     problem reports
    ui_helper.js     helper hints
    config.js        Firebase web config
carddb.json          card data: {cards, tokens, decks, planes}
dist/                the built site that gets uploaded (copied from app/dist)
tools/               scripts that built carddb.json (see section 5)
test/engine/         Node tests for the engine and scripts, plus simulators
test/review*/        reproductions from the three independent reviews (all should pass)
test/browser/        Playwright checks against a local build
test/t1-t13.py       early browser tests; stale (they fail the same way on the old deployed build), not regressions
docs/reviews/        the three review reports
```

---

## 4. How the engine works

**Event sourcing.** A game is a list of actions, and `state = replay(actions)` (`engine.js`).

- Each action is a small object such as `{t:'cast', p, iid, pay, seed}`.
- `st.seq` counts actions.
- Every browser replays the same list, so they all agree.
- Randomness comes from the action's `seed`. Nothing reads the clock or `Math.random` inside the engine.

**Actions.** These are the `case` labels in `apply()`:

- setup / keep / mulligan
- cast / playLand / activate / announce / choose / pass
- toStep / next / endTurn
- declareAttackers / declareBlockers
- move / tap / token / counter / damage / life
- planarRoll
- and more

There are also two special actions:

- `batch` applies several sub-actions as one step and one Undo. Sub-actions are marked `_sub`. They don't bump `seq` or reset the random counter.
- `manual` covers by-hand changes.

**Automation (`st.auto`).** With automation on:

- Cards with a script in `scripts.js` run it.
  - A script is `card(name, {enters, dies, attacks, cast, act, chaos, ...})`.
  - Each handler gets a `ctx` with helpers: `ctx.may`, `ctx.mayPay`, `ctx.gainLife`, `ctx.castFree`, `ctx.copySpell`, targets via `T.creature` / `T.player` / `T.perm` / `T.gy` with `distinct`/`min`/`max`, and so on.
  - `baseCtx` is also used by target `where` clauses. `runCtx` is the full context for running effects.
- When a script needs an answer, it raises a decision. `A.currentDecision(st)` shows whose answer is needed.
  - Decisions save the random seed, so the answer replays identically.
- Quick mode (`st.quick`) resolves small no-choice triggers without waiting.

**Stack order.** These rules were each fixed in a review; don't regress them:

- Triggers created while a spell is being cast go **above** it. That includes paying its mana, ward, and cast triggers.
- The same holds for activated abilities.
- Simultaneous triggers are put in APNAP order (`apnapOrder`).
- Players can move their own triggers up and down in the stack panel.

**Undo and Rewind** (`store.js`):

- The store keeps a checkpoint every 100 actions.
- Undo and Rewind restore the nearest checkpoint before the change and replay from there. It's verified identical to a full replay, and an undo takes about 75 ms.
- Undoing someone else's move asks first.

**Computer players** (`bot.js`):

- Exactly one browser drives the computers: the first human seat whose browser is present (`isBotDriver` in `store.js`).
- The wait before a move (`PACE`) runs once per move. Other people's clicks don't restart it (`botDue`); when they did, someone pressing Space repeatedly could freeze the game.
- If a computer's move doesn't change the game, it pauses and shows "Computer paused · Continue it".
- An Undo while computers are playing also pauses them.
- It follows must-attack and goad rules and uses the planar die.
- `STYLES` at the top of `bot.js` holds the numbers that make the three styles different. `cardValue` is the scale they're measured on (a plain 3/3 for three mana is about 10).
- It acts in five places: its main phases (`castOptions`, `abilityMove`, `otherMove`), when an opponent's spell is on the stack (`respondMove`), before it declares blocks (`defendMove`), after its own attack is blocked (`trickMove`), and combat (`planAttack`, `planBlocks`).
- `WAITS` lists cards it only casts at the right moment. `USES` lists which activated abilities it uses, and when.
- A mistake in one of the optional parts is caught by `safe()` and skipped, so it can't stop the game. The simulators count those as problems.

**Paying mana** (`autoPay` in `engine.js`):

- Ordinary sources first, colorless rocks before lands for generic costs, creatures last. Lands like Sungrass Prairie ({1}, {T}: Add {G}{W}) come in only when needed.
- Mana made beyond the cost goes to the pool (`pay.left`). Older saved actions don't have `left` and replay as before.
- `untappedMana` counts each permanent once.
- Optional extra costs charge themselves: modes with `can`/`pay`, and `onTargets` for Strive.

**The database drops empty lists.** `[[], [], [x]]` comes back as `{2: [x]}`. Local mode doesn't do this, so anything new that sends nested lists must accept both shapes (see `announce` in `auto.js`).

**Tips and private advice:**

- `tipsFor(st, me)` may only use what that player can see. `test/engine/tipsim.mjs` checks that it never points at someone else's hidden card and never changes the game.
- Trigger tips try the play on a copy of the game (`sandbox`) and look at what triggers.
- "What am I missing?" uses `claude-sonnet-5-6`, straight from the browser with the judge's key. Nothing about it is written to Firebase, because it includes the player's hand.

**Planechase:**

- Plane statics and hooks live in `engine.js`: `planeTrig`, `planeMana`, `landLimit`, extra turns, and so on. Plane effects live in `scripts.js`.
- The starting plane's "when you planeswalk here" doesn't trigger.
- Rolling the die costs {0} for the first roll each turn, then {1}, {2}, and so on.
- With automation off, planes put reminders on the stack (`PLANE_WANT`).
- Krosa's chaos and Fields of Summer say "may" but don't ask, since mana or life never hurts. Other "may" abilities ask.

---

## 5. Card data

`carddb.json` at the repo root is the source of truth. The build copies it into `dist/`. It was made with the scripts in `tools/`:

1. `tools/data/cards_min.json` and `decks_min.json` hold the deck lists (from MTGJSON's precon deck files for the FIC and 40K sets).
2. `cd tools/data && python3 ../fetch_scryfall.py` downloads card and token data from Scryfall.
3. `python3 ../build_data.py` writes `tools/carddb.json` with cards, tokens and decks.
4. `python3 ../add_planes.py ../carddb.json` adds the 45 planes and their tokens.
5. Copy the result to the repo root.

A rebuild from scratch may not match the current file byte for byte, so diff before replacing it.

---

## 6. Build and run locally

```
cd app
npm install
node build.mjs            # readable build, for testing
node build.mjs --min      # minified build, for deploying
python3 -m http.server 8768      # run from app/
# open http://localhost:8768/dist/index.html?local=1
```

`?local=1` runs a hot-seat table in one browser with no Firebase and no sign-in.

---

## 7. Tests

Engine tests are plain Node scripts. Each prints `N passed, 0 failed` and exits non-zero on failure. **Run each from its own folder**, because some read files by relative path:

```
for d in test/engine test/review test/review2 test/review3 test/review4; do (cd $d && for f in *.test.mjs; do node $f | tail -n 1; done); done
```

Simulators (in `test/engine`):

```
SEATS=3 node botsim.mjs 30                 # 30 computer-only games; SEATS=2..4, PC=1 for Planechase
SEATS=4 PC=1 MAXTURNS=120 node botsim.mjs 115 100   # games 100-114 (args: end index, start index)
DECKS=all node soak.mjs                    # automation soak test with replay checks
STYLES=timid,normal,aggressive USED=1 node botsim.mjs 60   # mixed styles; USED=1 lists reactions and abilities used
SAMPLE=1 node tipsim.mjs 6                 # tips across whole games, with samples of the wording
node v1eq.mjs                              # automation off must match the original engine exactly
(cd ../review2 && node mixed_sim.mjs)      # people and computers mixed
(cd ../review3 && node cp_undo_check.mjs)  # undo/rewind checkpoints vs full replay
```

Browser checks (`test/browser`) need Playwright with Chromium and the local server from section 6. Run them from the repo root:

```
PORT=8768 python3 test/browser/w7.py       # computer play, undo, pause/continue
PORT=8768 python3 test/browser/w8.py       # Planechase UI
PORT=8768 python3 test/browser/w9.py       # phase bar at 1280/1440
PORT=8768 python3 test/browser/v4.py       # styles, tips, private advice (Claude is faked), life changes; SIZE=1280x720 to change size
PORT=8768 python3 test/browser/u04_phasebar.py
PORT=8768 python3 test/browser/u04b_phasebar_bots.py   # with "Computer paused" showing, 4 seats
```

Results before the last deploy:

- every test file passed
- about 200 computer games (2 to 4 seats, with and without Planechase) finished with 0 problems
- the soak and mixed runs had 0 problems, and v1eq was identical
- the phase bar fit at 1280/1366/1440/1600

---

## 8. Deploying

Nothing deploys automatically. The site folder on DreamHost holds plain copies of the files in `dist/`.

1. **Build and commit.**
   - Do the work on a branch.
   - Run the tests.
   - `cd app && node build.mjs --min`, then copy `app/dist/{app.js,style.css,index.html,carddb.json}` into `dist/`.
   - Commit, merge into `main`, push.
   - **Don't** copy `dist/.htaccess` to the server. The server's copy has an extra `X-Robots-Tag` noindex line. `robots.txt` exists only on the server.
2. **Upload.**
   - A Claude cloud workspace can't reach DreamHost at all; its proxy blocks it. So uploads go through Joel's Chrome (Claude in Chrome), using DreamHost's web File Manager.
   - Open the File Manager. The session has stayed signed in, and it opens in the site folder. If it asks to connect, Joel enters the password himself. Claude never types it.
   - Find the hidden `<input type=file id="upload-placeholder" multiple>` (not the folder one), and fill it with `file_upload` from files under `/home/claude`.
   - In the "Replace?" dialog, tick "Do this for all files", then click "Upload and Replace".
   - Upload `app.js`, `style.css` and `carddb.json` (if it changed) first, and **`index.html` last**. index.html loads `app.js?v=<stamp>`, and the server sends it with `Cache-Control: no-cache`, so browsers switch only once the new index.html is up.
3. **Verify.**
   - Run `sha256sum dist/*` in the workspace.
   - In Chrome on the site, fetch each file with `cache: 'no-store'`, hash it with `crypto.subtle.digest('SHA-256', ...)`, and compare the first 12 hex digits.
   - Return only hashes or booleans from page JavaScript.
   - Then load the page and check the `app.js?v=` stamp.

The database rules are not part of the upload. They're only changed in the Firebase console. If they change, update `firebase/database.rules.json`.

**Live right now:** build `my295uxo` (December 24, 2026). SHA-256 prefixes:

| File | Hash |
|---|---|
| index.html | `8746833dbf92` |
| app.js | `28c2e4c55b39` |
| style.css | `96bb0b6a600d` |
| carddb.json | `5181961f5d8d` |

---

## 9. Rules for Claude sessions working on this

- Joel enters passwords and API keys himself (sign-in card or form tool). Never type them, never save them to memory, and never write them in files.
- Never put Joel's email address in shell commands. A privacy plugin blocks commands that pair it with an identity. Commits use the default git identity.
- Don't touch Joel's other sites on the same DreamHost account, or Bluehost.
- Joel is often on his phone. Give him single links or copyable steps.
- Talk to Joel in plain, direct language, with no hype.
- Review agents get read-only instructions:
  - no edits, commits, pushes or deploys
  - no browser or device tools
  - no sign-ins
  - no Firebase, Google Cloud, GitHub or hosting changes
  - no visiting the live site

---

## 10. History

| When (Dec 2026) | What |
|---|---|
| 6 | First version (Final Fantasy decks, manual play), then card automation deck by deck, automation on by default, the Warhammer 40K decks, ability icons and the Icon key |
| 15–16 | Site moved from Bluehost to DreamHost (done in a separate chat, "Dreamhost migration") |
| 18 | Computer player and Planechase (26, then 45 planes) |
| 18 | Review 1 ([docs/reviews/review1.md](docs/reviews/review1.md)): 1 blocker, 14 major, 22 minor, 5 cosmetic. All fixed. |
| 18 | Review 2 ([review2.md](docs/reviews/review2.md)): fixes for random picks across questions, optional costs, ward order, X/adventure mana value, mana-creature bonuses, plane details, goad, protection, faster undo |
| 18 | Review 3 ([review3.md](docs/reviews/review3.md)): 19 fixed and 5 partly fixed, plus 10 new problems. All new problems fixed and deployed in build `mxtl6fam`. |

| 24 | Version 4: computer styles and better computer play, private tips, "What am I missing?", life changes shown. Review 4 ([review4.md](docs/reviews/review4.md)) and an expert playtest ([expert-playtest.md](docs/reviews/expert-playtest.md)); their findings fixed. Then a recheck of the fixes ([review5.md](docs/reviews/review5.md)). |

### Ideas from the expert playtest, not built

- Let the computer play a seat while someone steps away, then hand it back.
- A "since your last turn" recap.
- Optional stops after blocks and at a computer's end step, so people can respond without pressing Hold on in time.
- Rematch with random decks.
- A game summary to paste into the group chat.
- "Can hit you for N" on each opponent's plate.
- Choosing which lands tap in the payment window.
- Computers don't use convoke, delve, blitz or foretell.

### Small things still open

- `test/t1–t13.py` are out of date and could be deleted or rewritten.
- `.cpanel.yml` (Bluehost) does nothing now and could be deleted.
