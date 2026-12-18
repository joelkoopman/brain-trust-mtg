# Brain Trust MTG, third QA pass: re-check of the second review's fixes (main a492c0d)

**Result:** 19 of the 24 previous findings are fixed and 5 are partly fixed. None is unfixed.
**New problems:** 1 major, 7 minor, 1 cosmetic. The major one is old code that the M1 fix now lets players hit.

I worked only in `/home/claude/review3`:
- `repo` is a clone of main a492c0d, built with `node build.mjs` and served on port 8781 with `?local=1`. I stopped the server afterwards.
- `prev` is a clone of efb8235 (main before the fixes), used only to tell old bugs from new ones.
- Nothing in `brain-trust-mtg` or `bt-work` was touched. I didn't sign in anywhere or visit the live site.

The engine checks live in `/home/claude/review3/repro/*.mjs` and run with `node <file>`. The browser scripts are `/home/claude/review3/repro/u*.py`; they need the server on 8781. Screenshots go to `/home/claude/review3/shots`.

---

## Previous findings

| ID | Status | Evidence |
|---|---|---|
| M1 random re-roll (Furnace Layer, Kefka) | **Fixed** | `test/review2/random_reroll.test.mjs` 2/2 (30 and 20 seeds). The random picks now match the question. This exposed N1 below. |
| M2 computer "pays" without tapping | **Fixed** | `bot_pay` 2/2. `repro/mpay.test.mjs`: the computer's Key to the City taps both lands and draws, and its ward {2} payment from floating {W} plus one Plains empties the pool and taps the land. |
| M3 ward under the spell | **Partly fixed** | For spells it works: `ward_order` 4/4, and `repro/ward_stack.test.mjs` 5/6 (forced target plus Inexorable Tide, casting in response, Chaos Mutation with two warded targets, pay one and decline the other, pay both). For **activated abilities** the ward trigger still goes under the ability (N2). |
| M4 X and adventure mana values | **Fixed** | `ff_xspells` 3/3. |
| M5 Yuna and Biophagus with autopay | **Fixed** | `mana_creatures` 2/2, and autopaying Biophagus into Lictor gives one counter. Side effect: N3. |
| m1 starting plane triggers | **Fixed** | `planes_start` 3/3. With automation off, the starting plane also gets no reminder. |
| m2 goad never ends; wrong attack target | **Fixed** | `goad` 3/3. Goad via the menu (`side2.test.mjs`): the goader is recorded, the computer attacks Cat instead of 3-life Ann, both attack reminders appear, and "Remove goad" works. Remaining small issues are in N8. |
| m3 Onakke "all creatures are black" | **Fixed** | `planes` Onakke check. Snuff Out has no target under Onakke (`side2`). |
| m4 Bloodhill under owner's control | **Fixed** | `planes` 37/37. |
| m5 Quicksilver land play | **Fixed** | `planes` 37/37. It now needs and uses up a land play. |
| m6 Sokenzan in main 1 | **Fixed** | `planes_sokenzan` 2/2. The extra combat and main come after main 2 (`combatAfterMain2`), not right after main 1. The order of phases is the same: main, combat, main, combat, main. |
| m7 Planechase with automation off | **Partly fixed** | The statics are now consistent: Gavony, Sokenzan, Onakke (keyword and colour), Truga and Llanowar all apply by hand (`side2`). Reminders appear for to, away, upkeep, first main, end step and roll triggers. **11 planes still get no reminder** (N5). |
| m8 protection vs Equip | **Fixed** | `protection` 4/4. Also, Bob's Eye of Nidhogg on Greyfax goes to the graveyard and back to Bob's hand when Vexilus enters, and Skullclamp falls off Reaver Titan (`side2`). |
| m9 Overgrowth in autopay | **Fixed, with regressions** | `fixes_40k` Overgrowth check passes. Three new side effects are in N4. |
| m10 Partner with | **Fixed** | `ff_scions` 2/2. With automation off there is still no reminder, because `engine.js:276` only fires it when automation is on. |
| m11 slow Undo, Rewind and load | **Fixed** | Browser test, 1,355-action, 64-turn, 4-player Planechase game: first load 0.86 s, Undo 0.15–0.24 s, Rewind 0.18–0.24 s, `E.replay` 0.51 s in the page. In node, Undo takes 2–49 ms and the slowest rewind 136 ms. |
| m12 presence after reconnect; dropped computer moves flagged as stuck | **Fixed** (code reading) | `.info/connected` re-marks presence. `droppedSeq` stops a dropped computer move from counting as "stuck". One new gap is in N6. |
| m13 Lair Zombies given to opponents | **Fixed** | `bot_targets` 2/2. |
| m14 Chaos Mutation, same controller | **Fixed** | `fixes_40k` 9/9. There is now one target group per player. |
| m15 tests import `bt-work` | **Fixed** | All imports under `test/` are relative. |
| m16 must-attack target | **Fixed** | `bot_mustattack` 2/2. |
| c1 phase bar overlap | **Fixed** for the reported case | `repro/u04_phasebar.py`: three people in main 1 at 1280, 1366, 1440, 1600 and 1920. No overlapping labels or groups, no nav overflow, and the buttons don't overlap. The draw step is fine too. A remaining overflow is in N7. |
| c2 duplicate computer names | **Fixed** (code reading) | `main.js:92` now picks the lowest unused "Computer"/"Computer k". |
| c3 plane "may" abilities | **Partly fixed** | Undercity Reaches now asks. Fields of Summer (`scripts.js:1138`) and Krosa's chaos (`:1129`) still happen without asking. |

---

## New problems (most severe first)

### N1 · MAJOR — Kefka casting two spells gives them the same stack id, and the game stalls

This is old code, but before the M1 fix Kefka usually cast nothing (the offered cards weren't the exiled ones). Now it casts what you pick.

- **Found by:** `botsim.mjs` with `SEATS=4 MAXTURNS=120`, game 104: "STUCK no progress on announce sp533ft46" at turn 31, end step. `repro/stuck104.mjs` shows the state.
- **Repro:** `node /home/claude/review3/repro/kefka_two_spells.test.mjs` (deterministic).
- **Steps:**
  1. Ann controls Kefka, Dancing Mad.
  2. Bob's graveyard holds only Path to Exile; Cat's holds only Swords to Plowshares.
  3. In Ann's end step, the trigger exiles both. Ann chooses to cast both.
- **Expected:** two spells on the stack, each with its own target prompt.
- **Actual:**
  - Both spells get the id `sp14ft1`.
  - The top spell's target prompt ("Exile which creature?") can't be answered: `announce` looks the id up with `st.stack.find`, finds the bottom spell, and does nothing.
  - The person is stuck at the prompt, and the computer stalls.
  - Anything else that finds a spell by id hits the wrong one too: ward's `itemId`, countering, `noteResolved`.
- **Old or new:** the same failure happens at efb8235 when the random picks are forced, so the bug is old. The M1 fix makes it reachable in ordinary games.
- **Suspect:** `auto.js:488`. `castFree` uses `sfx: 'f' + it.id`, so every spell cast by one resolution gets id `'sp' + st.seq + sfx` (`engine.js:892`). The Kefka loop is at `scripts.js:631`.

### N2 · MINOR — Ward still goes under an activated ability whose only legal target is warded (the rest of M3)

- **Repro:** `repro/mpay.test.mjs`, check 5.
- **Steps:**
  1. Ann's Inquisitor Greyfax activates "{1}, {T}: Tap target creature an opponent controls".
  2. Bob's Bronze Guardian is the only legal target, so it is picked automatically.
- **Expected:** the ward trigger goes above the ability. Unpaid, it counters the ability.
- **Actual:**
  - The stack is `[Bronze Guardian trigger, Greyfax ability]` (bottom → top).
  - The ability resolves first ("Bronze Guardian becomes tapped", plus a Clue). Then ward says "The spell or ability is already gone".
- **Suspect:** `engine.js:1032–1033`. `A.prepareActivated` runs `autoAnnounce`, then `setTargets`, then `wardCheck` (`auto.js:146`). The ward trigger is pushed before `st.stack.push(abItem)`.
  - The same ordering puts "targeted by an activated ability" triggers (`noteTargeted`) under the ability.
  - The `stack0` fix in `castSpell` has no counterpart in the `activate` case.

### N3 · MINOR (regression from the M5 fix) — Biophagus arms its bonus when the site taps it for an ability or an optional cost

- **Repro:** `repro/bio_ability.test.mjs`. Each check runs once with Biophagus available and once without it as a control.
- **Steps:**
  1. Pay Bone Sabres' Equip with autopay, or let Hormagaunt Horde's "pay {2}{G}" tap Biophagus. Both use `payMana`.
  2. Then cast Lictor paid only with Forests.
- **Expected:** no extra counter. The Biophagus mana wasn't spent on a creature spell.
- **Actual:** Lictor enters with a +1/+1 counter, and the log says "Genomic Enhancement: if this mana is spent on a creature spell…". The control run gives 0 counters.
- **Suspect:** `engine.js:865`. `payMana` now calls `manaCreatureBonus` for every payment: abilities, equip, ward, Terra and the other `mayPay` costs, Mortarion. The undo for noncreature spells exists only in `castSpell` (`engine.js:886–889`).
  - Yuna is fine: her bonus doesn't depend on what the mana pays for.
  - This also affects the computer, which always pays this way.

### N4 · MINOR (regressions from the m9 fix) — Overgrowth with autopay

`payMana` no longer calls `manaExtras`. Instead `manaSources` turns the enchanted land into a 3-mana, G-only source (`engine.js:1268`). Repro: `repro/side2.test.mjs`, Overgrowth checks.

- **(a) Extra {G} is lost.** A Forest with Overgrowth pays Rampant Growth ({1}{G}) on its own. The third {G} is lost; it should float in the pool. Before the fix, the {G}{G} went to the pool. By hand, tapping still gives {G}{G}{G}.
- **(b) Overgrowth on a non-green land.** On an Island, autopay lists the Island as 1 {U}, and paying with it no longer adds the {G}{G}. Before the fix, `manaExtras` added it.
- **(c) Multicolour lands.** On Command Tower (G/U/R for Tyranids), the source becomes G-only. Autopay can no longer use that land for {U} or {R}.

### N5 · MINOR — Planechase with automation off: 11 planes' triggered abilities still get no reminder (the rest of m7)

- **Repro:** `node repro/planes_manual_scan.mjs` prints, for each plane, the reminders it gets and the ones it doesn't.
- **Planes affected:** Fields of Summer, Goldmeadow, Immersturm, Bloodhill Bastion, Takenuma, Undercity Reaches, Paliano, Orochi Colony, Minamo, Isle of Vesuva and Murasa.
- **Expected:** a reminder on the stack whenever the plane's ability triggers, as `planeTrig`'s new comment intends ("by hand: a reminder when the plane has that ability").
- **Actual:** nothing appears.
- **Suspect:** the callers are still gated on automation:
  - `engine.js:204` (`creatureLeaves`: `st.auto && …`)
  - `:286–287` (`creatureEnters`/`landEnters`, inside `if (st.auto) {`)
  - `:718` (`combatHit`)
  - `:935` (`anyCast`, inside the `st.auto` block of `castSpell`)

### N6 · MINOR (code reading) — Presence comes back after a reconnect for a game the player has left

- **What happens:**
  1. Leaving a table (`main.js:79`, `location.hash = ''`) closes the GameController but doesn't remove presence.
  2. The new `.info/connected` watcher (`net.js:93–100`) stays registered for that game id.
  3. Before the fix, the next network drop cleaned up that stale entry. Now every reconnect writes it back, for as long as the site stays open on any page.
- **Effect:** the player still counts as "present" at the old table. If they are the lowest-seat person there, `isBotDriver` picks them, and nobody else drives the computers. The other players see the computers stop and no "paused" banner (the same symptom as m12).
- **Expected:** leaving a table removes presence and stops the watcher.

### N7 · COSMETIC — The phase bar is cut off at 1280–1440 while the "Computer paused" button shows

- **Repro:** `python3 repro/u04b_phasebar_bots.py`. Screenshots: `shots/u04b_1440_paused.png`, `u04b_1280_paused.png`, `u04_topbar_1280_4p_paused.png`.
- **When:** a 4-seat table with computers, on a computer's turn, with the computers paused. This is the state after every Undo or Rewind in a computer game.
- **What's visible:**
  - The nav scrolls: hidden by 94 px at 1280, 91 px at 1366, 123 px at 1440.
  - Untap, Upkeep and Draw, plus Main 2, End and Clean, are off-screen.
  - The right-hand side holds "⏸ Computer paused · Continue it", "Computer 3 · Main 1" and "✋ Hold on".
  - It's fine at 1600, and fine at every width once the computers are running.
- **Suspect:** `style.css:504–509`. The new narrow-width rules don't shorten the `.bot-resume` button (`ui_table.js:154`) or the waiting label.

### N8 · MINOR — Goad via the menu: the goader is whoever clicks, and with automation off it survives the creature leaving play

- **Goader is the clicker:** `{ t: 'goad', v: true }` records `by: p`, the seat that clicks (`engine.js:1190`, `ui_table.js:397`). If the creature's controller, or a third player, marks it (in hot-seat, whoever "Play as…" is set to), "attacks a player other than X" uses the wrong X. For the computer this means no restriction at all.
- **Automation off:** the flag is only cleared on leaving the battlefield when automation is on (`engine.js:231`). A goaded creature that dies and comes back is still goaded. Check: `side2.test.mjs`, "automation off".
- **Display:** nothing on the card shows that it's goaded, and the menu still offers "Goad" for a creature goaded by Eye of Nidhogg.

### N9 · MINOR (old) — Triggers from mana paid while casting stay under the spell

- **Repro:** `repro/ward_stack.test.mjs`, check 5.
- **Steps:**
  1. Bob controls Avalanche of Sector 7.
  2. Ann casts Arcane Signet, paying with Sol Ring.
- **Expected:** Avalanche's trigger goes above Arcane Signet. It triggered during casting, so it goes on the stack once the spell is cast.
- **Actual:** the stack is `[Avalanche trigger, Arcane Signet]` (bottom → top), so the Signet resolves first.
- **Suspect:** `engine.js:887` (`payMana`) runs before `stack0` is taken at `:895`.
  - The same happens in the `activate` case (`artifactAbility` and the Clue triggers at `engine.js:1024–1029`, before the push).
  - It was like this before the fixes as well.

### N10 · MINOR (old) — Biophagus tapped by hand and spent on a noncreature spell still gives the next creature a counter

- **Repro:** `side2.test.mjs`, "by hand: Biophagus mana spent on Arcane Signet".
- **Steps:**
  1. Tap Biophagus with the `addMana` action.
  2. Spend that mana on Arcane Signet.
  3. Cast Lictor with Forests.
- **Expected:** no extra counter.
- **Actual:** Lictor gets +1 counter.
- **Why:** the "only for creature spells" fix only covers autopay (`engine.js:886–889`). The armed bonus from a hand tap isn't tied to where the mana is spent.

### Smaller notes

- **Transdimensional Scout (Canoptek Wraith):** a person is still asked even when they can't pay {3}. The script then logs "Not enough untapped mana", so nothing is free (`scripts.js:956`, which doesn't use `mayPay`).
- **`v1eq.mjs` with 30 games:** game 23 differs from version 1 in the same way at efb8235, so this isn't new. Everflowing Chalice in zone "gone" keeps `{charge: 4}` in version 1 and `{}` in version 2. It's harmless (stale counters on a card that no longer exists). The default 20 games doesn't reach it.
- **Same random numbers within one action (code reading, old):** every scripted resolution restarts the random stream at `randN = 0` with the action's seed. Two random items resolved by one action (quick-resolve, or after a `choose`, which now restores `d.seed`) therefore draw the same numbers. I didn't see a visible case.

---

## What I ran

- **Engine suites** (`test/engine/*.test.mjs`, 15 files): 655 passed, 0 failed.
- **Previous reviews' tests:**
  - `test/review2/*.test.mjs` (20 files): 109 passed, 0 failed.
  - `test/review/*.test.mjs` (13 files): 64 passed, 0 failed.
  - `r_longsoak.mjs 8`: 0 problems, replays ok.
- **My checks** (`/home/claude/review3/repro`):
  - `mpay.test.mjs`: 14 of 16 pass. It covers ward from lands, from the pool, and from pool plus land, an unaffordable ward, Terra with 2 lands and with 1, Hormagaunt Horde with and without mana, Key to the City for the computer, Banon with and without mana, Blue Mage's Cane, and the computer paying ward with pool mana. Both failures are N2.
  - `ward_stack.test.mjs`: 5 of 6 (N9).
  - `side2.test.mjs`: 14 of 19 (N4 ×3, N10, N8).
  - `bio_ability.test.mjs`: 0 of 2 (N3).
  - `kefka_two_spells.test.mjs`: 1 of 3 (N1).
  - `planes_manual_scan.mjs` (N5).
- **Undo and Rewind equal to a full replay:**
  - `cp_undo_check.mjs` copies `store.js` `onActions`/`checkpoint` and runs it against the real engine on 6 games (2, 3 and 4 seats, with and without Planechase, up to 904 actions). It covers undo ×5, rewinds to 20 or more points (checkpoint boundaries and earlier turns), a replayed branch, and a new branch of 250 computer moves with undo and rewinds inside it. Result: 224 of 224 states are identical to `E.replay`.
  - In the browser (`u_cp.py`, 1,355-action game): Undo ×3; rewinds to 5 turns ago, 2 turns ago and within the turn; 25 new moves; Undo and rewinds on the new branch; then a reload. All 11 states equal `E.replay(g.actions)`, with no page errors.
- **botsim:**

  | Seats | Planechase | Max turns | Games | Problems |
  |---|---|---|---|---|
  | 2 | no | default | 30 | 0 |
  | 3 | no | default | 30 | 0 |
  | 4 | no | default | 25 | 0 |
  | 2 | yes | default | 20 | 0 |
  | 3 | yes | default | 25 | 0 |
  | 4 | yes | 100 | 20 | 0 |
  | 4 | no | 120 | 20 | 1 (game 104, N1) |

- **Soak runs:** `soak.mjs` 40 games, `DECKS=all QUICK=1` 40 games, and `DECKS=40k` 30 games: 0 problems.
- **Mixed tables:** `mixed_sim.mjs` with 15 games at 3 seats and 12 games at 4 seats with Planechase: 0 problems.
- **`v1eq.mjs 30`:** 29 identical, plus game 23 (old, see the smaller notes).
- **Browser:**
  - `u04_phasebar.py` (c1) and `u04b_phasebar_bots.py` (N7).
  - The second review's `u01`, `u02`, `u03`, `u05`, `u07` and `u08`, re-pointed to port 8781: no errors and the same behaviour as last time. In `u05`, "miracle badge element: False" comes from the script's selector; the screenshot shows the "Miracle!" badge, as it did in the second review.

**Summary:** the second review's fixes hold up. Ward on spells, the computer paying for real, random picks, mana values, plane fixes, goad, protection and the faster Undo all check out. The checkpoint-based Undo and Rewind give exactly the full-replay state in node and in the browser, at about 0.2 s on a 1,355-action game.

The one major problem is N1: Kefka casting two spells gives them the same stack id, which stalls the game. It's old code that the M1 fix now lets players hit. Fix that first, then N2 (ward under auto-targeted activated abilities) and N3 (Biophagus armed by ability and optional-cost payments).
