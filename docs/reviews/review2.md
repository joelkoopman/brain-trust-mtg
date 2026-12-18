# Brain Trust MTG, second independent QA review (branch v2, source 2d012d8)

**Counts:** 0 blocker · 5 major · 16 minor · 3 cosmetic

I worked only in `/home/claude/review2`: a clone at `/home/claude/review2/repo` (branch v2), built with `node build.mjs`, served on port 8771 in local hot-seat mode. I didn't sign in anywhere and didn't touch the live site, Firebase or anything in `/home/claude/brain-trust-mtg` or `/home/claude/bt-work`.

## How to run the reproductions

- **Engine checks:** `cd /home/claude/review2/repro && node <file>.test.mjs`. Each check prints `✗` with the rules-correct expectation when it fails, then a pass/fail count. `common.mjs` re-exports `repo/test/engine/harness.mjs` and adds Planechase helpers: `pcGame`, `setPlane`, `chaos`.
- **Browser scripts (`u01`–`u08 *.py`):** start a server first with `cd /home/claude/review2/repo/app && python3 -m http.server 8771`. Then run `python3 /home/claude/review2/repro/uNN_*.py`. The helpers are in `repro/ui.py`, adapted from `playtest/drv.py`. Screenshots go to `/home/claude/review2/shots`.
- **Simulations:**
  - `repro/mixed_sim.mjs N seats` plays games where seat 0 is a random "person" and the other seats are the computer. Add `PC=1` for Planechase.
  - `repro/gen_long_bot_game.mjs` builds the long game used by `u06_perf.py`.

---

## Findings (most severe first)

### M1 · MAJOR — A random pick made before a question is rolled again when the answer comes in (Furnace Layer, Kefka)

- **Repro:** `repro/random_reroll.test.mjs` (the ✓/✗ checks) and `repro/random_reroll_detail.mjs` (prints who was asked and who discarded, and which cards Kefka offered vs exiled).
- **Steps (Furnace Layer):**
  1. Planechase game. Planeswalk to Furnace Layer.
  2. The "to" trigger picks a player at random and asks *that* player to discard (privately).
  3. That player answers.
- **Expected:** the player who was asked discards the card they chose.
- **Actual:** in 21 of 30 seeds a different player is picked when the answer arrives. Example: Ann is asked and picks her Prairie Stream. The log then says "Furnace Layer picks Bob at random", Bob discards a Mountain and loses 3 life, and Ann keeps her card. Bob is never asked.
- **Steps (Kefka, Dancing Mad, Revival Trance):**
  1. End step trigger: "exile a card at random from each opponent's graveyard", then "you may cast any of these".
  2. The cards offered are not the cards that end up exiled (20 of 20 seeds).
  3. Pick Tireless Tracker. Collective Effort and Hero's Blade get exiled instead, and nothing is cast.
- **Why:**
  - The script runs up to the question, the state is rolled back, and the script runs again when the `choose` action arrives.
  - `rand()` seeds from `st.actSeed`. That is the *answering* action's seed, not the seed of the action that started resolving.
  - The decision object doesn't keep the original seed.
- **Suspect:** `auto.js:288` (`rand`) together with `auto.js:226` (Pause → `st.decision`, no seed saved) and `engine.js:939`. Scripts affected: `scripts.js:1124` (`furnace`) and `scripts.js:627` (Kefka `endStep`). Any future script that rolls before asking has the same problem.

### M2 · MAJOR — The computer answers "Yes" to every "pay {N} (tap it yourself)" question and never pays

- **Repro:** `repro/bot_pay.test.mjs`.
- **Steps:**
  1. A computer-controlled Terra (two untapped lands) deals combat damage.
  2. It's asked "Pay {2} (tap it yourself) to return a creature card…?" and answers Yes.
  3. Mog returns to the battlefield. Both lands stay untapped.
  4. Ward: a computer casts Path to Exile on Hraesvelgr (ward {2}) with its only land. The log says "Ann pays the ward cost", nothing is tapped, and Hraesvelgr is exiled.
- **Expected:** decline when it can't pay, or tap the mana when it says yes. Ward should counter the spell.
- **Actual:** free effects. The same applies to:
  - Key to the City's draw
  - Hormagaunt Horde's return
  - Interceptor's return
  - Transdimensional Scout
  - Blue Mage's Cane "cast a copy by paying {3}"
  - **every ward payment**
- **Suspect:** `bot.js:94–98` (`answerDecision` yes/no: anything not matching the "life/control" regex returns `true`). The scripts rely on people tapping the mana themselves (`scripts.js:786` ward, `:439`, Terra and the others).

### M3 · MAJOR — Ward does nothing when the spell's target is picked automatically: the ward trigger goes on the stack *under* the spell

- **Repro:** `repro/ward_order.test.mjs`, checks a) and b) of the file.
- **Steps:**
  1. Bob has Bronze Guardian (ward {2}) and no other creature.
  2. Ann casts Path to Exile. It's the only legal target, so the target is chosen as the spell is cast.
  3. Look at the stack.
  4. The stack reads `[Bronze Guardian trigger, Path to Exile]` (bottom → top).
  5. Everyone passes: "Path to Exile exiles Bronze Guardian", then "Bronze Guardian: trigger resolves — The spell or ability is already gone".
- **Expected:** the ward trigger is on top and resolves first. Unpaid, it counters Path.
- **Actual:** ward is skipped. When the target is chosen later (two legal targets), the order is correct.
- **Affected cards:** Bronze Guardian (and every Limit Break artifact it wards), Ghyrson Starn (a Tyranid legend option), Zoanthrope, Tyranid Harridan, Lord of Change and Hraesvelgr.
- **Suspect:** `engine.js:878`. `A.prepareSpell` auto-targets and `wardCheck` (`auto.js:134`) pushes the trigger *before* `st.stack.push(spItem)` on the next line. The "move spell below new triggers" code at `engine.js:927–929` removes the spell and re-inserts it at the same index, so it does nothing.

### M4 · MAJOR — Cast triggers ignore X and adventure mana values (Y'shtola, the Scions commander, and G'raha Tia)

- **Repro:** `repro/ff_xspells.test.mjs`.
- **Steps:**
  1. Y'shtola on the battlefield. Cast Exsanguinate with X=3 (mana value 5).
  2. Bob loses only 3. Y'shtola's "noncreature spell with mana value 3 or greater" doesn't trigger.
  3. Cast Swift End (Murderous Rider's adventure, mana value 3). Y'shtola again doesn't trigger.
  4. G'raha Tia with Champions from Beyond at X=2 (mana value 4) asks "pay 2 life for a Hero with 2 counters".
- **Expected:** mana value on the stack includes X (CR 202.3e), and an adventure has its own mana value. Y'shtola should deal 2 damage to each opponent and gain 2 life. G'raha should ask for 4 life and give 4 counters.
- **Actual:** `mv` is the printed `cmc` without X, and 0 for any card cast with a face.
- **Suspect:** `engine.js:888` `const mv = face ? 0 : d.cmc || 0;`. It feeds `castNoncreature` ("mana value 3 or greater"), the trigger `data.mv` and `castBigCreature`.

### M5 · MAJOR — Yuna's Grand Summon and Biophagus's Genomic Enhancement are lost when "Pay & cast" (or the computer) taps them

- **Repro:** `repro/mana_creatures.test.mjs`.
- **Steps:**
  1. Yuna, Grand Summoner and three lands. Cast Chocobo Knights with the autopay result, as "Pay & cast" does.
  2. Autopay taps Yuna, and the Knights enter with no counters.
  3. Same with Biophagus paying for Lictor: no extra counter.
- **Expected:** two +1/+1 counters from Yuna; one extra from Biophagus.
- **Actual:** the bonus is only set up when the creature is tapped by hand (the `addMana` action). `payMana` doesn't run it. Yuna is a Counter Blitz legend option, and the computer always pays this way.
- **Suspect:** `engine.js:1024–1025` (only in `case 'addMana'`). `payMana` (`engine.js:840`) needs the same hook.

### m1 · MINOR — The starting plane triggers its "When you planeswalk to…" ability

- **Repro:** `repro/planes_start.test.mjs`.
- **Steps:** start a Planechase game whose first plane is Littjara, Panopticon or Spectrox Mines.
- **Expected:** no abilities of the starting plane trigger. The Planechase FAQ, "Starting a Planar Magic Game", says "No abilities of that card trigger as a result."
- **Actual:**
  - The first player gets two Shapeshifters on turn 1 (the "to" trigger plus upkeep).
  - With Panopticon they draw two extra cards.
  - With Spectrox Mines they lose 6 and get two Treasures.
  - This affects 10 of the 45 planes; Furnace Layer, Aretopolis, Kilnspire, Grove, Great Aerie and Quicksilver Sea behave the same way. It is also visible in `shots/u03_plane_1280.png`'s log: "Littjara: trigger resolves" twice on turn 1.
- **Suspect:** `engine.js:957` calls `planeswalk(st, 'the game begins')`, which fires `planeTrig(st, 'to', …)` (`engine.js:556`).

### m2 · MINOR — Goad never ends, and the computer attacks the player who goaded it

- **Repro:** `repro/goad.test.mjs`.
- **Steps:**
  1. Ann's Eye of Nidhogg enchants Bob's Biophagus. Ann then puts the Eye in the graveyard.
  2. Biophagus is still `goaded`.
  3. Separately: with Bob as a computer and Ann at the lowest life, Bob's goaded creature attacks Ann.
- **Expected:** goad lasts only while the Eye is attached. A goaded creature attacks a player other than the goading player if able.
- **Actual:**
  - `goaded` is a plain `true` that nothing clears. It survives the aura leaving, and isn't in the leave-the-battlefield reset list.
  - The goading player isn't recorded, so the computer picks the lowest-life opponent.
  - The attack reminder doesn't mention it either.
- **Suspect:** `scripts.js:453` (sets `goaded = true`); `engine.js:231` (reset list); `bot.js:223`; `auto.js:550`.

### m3 · MINOR — Onakke Catacomb: "All creatures are black" isn't applied

- **Repro:** `repro/planes.test.mjs` (Onakke check). Also: under Onakke, Snuff Out ("destroy target nonblack creature") still auto-targets Biophagus.
- **Expected:** every creature is black (Snuff Out has no legal target; color checks see black).
- **Actual:** only deathtouch is added.
- **Suspect:** `engine.js:88`. No color override exists anywhere.

### m4 · MINOR — Bloodhill Bastion chaos returns the creature under its owner's control, not yours

- **Repro:** `repro/planes.test.mjs` (Bloodhill check).
- **Steps:** Ann controls Bob's Biophagus. Chaos on Bloodhill Bastion.
- **Expected:** "return it to the battlefield under your control". It comes back to Ann.
- **Actual:** it comes back to Bob.
- **Suspect:** `scripts.js:1141`. It shares `blinkRun` (`scripts.js:1118`, owner's control) with Immersturm, whose text does say owner's.

### m5 · MINOR — Quicksilver Sea chaos plays a land even when your land play is used, and doesn't use it up

- **Repro:** `repro/planes.test.mjs` (Quicksilver land check).
- **Steps:** play your land for the turn, then roll chaos with a land on top. Answer "play Plains?" Yes.
- **Expected:** a land can't be played without an available land play, and playing one uses it (CR 305.2–305.3).
- **Actual:** the land is put onto the battlefield, and `landDrops` is unchanged.
- **Suspect:** `scripts.js:1177`.

### m6 · MINOR — Sokenzan chaos in main phase 1 gives the extra combat but not the extra main phase

- **Repro:** `repro/planes_sokenzan.test.mjs`.
- **Steps:** roll chaos on Sokenzan in main 1, then step through the turn.
- **Expected:** main 1 → (extra) combat → (extra) main → combat → main 2.
- **Actual:** main1 → combat → … → endcombat → combat → … → endcombat → main2. There's no main phase between the combats. Main 2 works.
- **Suspect:** `scripts.js:1127` (uses `extraCombats`, the Tifa mechanism, which adds no main phase); `engine.js:507,526`.

### m7 · MINOR — Planechase with "Automate cards" off applies plane effects inconsistently

- **Repro:** `repro/planes_noauto.test.mjs`.
- **Steps:** Planechase game with automation off.
- **Actual:**
  - Krosa's +2/+2 and Sokenzan's +1/+1 apply.
  - Sokenzan's haste, Gavony's vigilance and Onakke's deathtouch don't. They sit inside the `st.auto` block of `kwOf`.
  - Panopticon's extra draw and Horizon Boughs' untap apply.
  - Plane triggers (Littjara, Naar Isle…) aren't even put on the stack as reminders. Only chaos is.
- **Expected:** one consistent behaviour, either all statics or reminders only.
- **Suspect:** `engine.js:88` (inside `if (st.auto…)`) vs `engine.js:133–136`; `engine.js:545` (`if (!scripted && key !== 'chaos') return`).

### m8 · MINOR — Protection from everything (Vexilus Praetor) doesn't stop Equip, and Equipment doesn't fall off

- **Repro:** `repro/protection.test.mjs`.
- **Steps:**
  1. With Vexilus Praetor out, Ann equips Skullclamp to her own commander Greyfax. It attaches.
  2. Separately: Greyfax already wears Skullclamp when Vexilus enters. Skullclamp stays attached; Greyfax is 4/2.
- **Expected:** protection from everything makes Greyfax an illegal target for any Equip (Ann's included). Attached Equipment becomes unattached (state-based action 704.5n).
- **Actual:** as described. Targeting by spells is correctly refused, including Ann's own Swords to Plowshares.
- **Suspect:** `engine.js:783` (equip resolution checks no protection or legality); no SBA in `sba()`.

### m9 · MINOR — Autopay doesn't know about Overgrowth's extra {G}{G}

- **Repro:** `repro/fixes_40k.test.mjs` (Overgrowth check).
- **Steps:** a Forest enchanted with Overgrowth plus an Island, then cast Lictor ({3}{G}).
- **Expected:** payable (G G G + U).
- **Actual:** `autoPay` returns null, so "Pay & cast" isn't offered. `manaSources` lists the Forest as 1 mana; the {G}{G} is only added after tapping (`manaExtras`).
- **Suspect:** `engine.js:1216–1228`. This was listed as fixed; Chromatic Lantern, Toxicrene, New Horizons and Sceptre now pass.

### m10 · MINOR — "Partner with" (Alisaie / Alphinaud Leveilleur) isn't automated and leaves no reminder

- **Repro:** `repro/ff_scions.test.mjs`.
- **Steps:** cast Alisaie (or Alphinaud).
- **Expected:** an enters trigger: target player may search for the partner.
- **Actual:** "Alisaie Leveilleur resolves" and nothing else. No trigger is put on the stack, not even a manual one, because the enters ability only appears inside reminder text.
- **Suspect:** `scripts.js:434` (Alphinaud has only `castSecond`; Alisaie has no script); the trigger parser skips parenthesised reminder text.

### m11 · MINOR — Late in long 4-player games, Undo, Rewind and page load take about 2 seconds

- **Repro:** `repro/gen_long_bot_game.mjs`, then `python3 repro/u06_perf.py` and `u06b_profile.py`.
- **Setup:** a 1,625-action, 69-turn, 4-player Planechase game with 84 permanents.
- **Measurements:**
  - `E.replay`: 1.7 s in the page, 2.5 s in node.
  - Undo round trip: 1.9 s.
  - First load: 2.4 s.
  - An ordinary action: about 100–190 ms.
  - A toast: about 40 ms. That is fine now; it was 150 ms in the previous review.
- **Expected:** comparable to the previous review's 0.3 s replay (1,300 actions, 54 permanents).
- **Actual:** the replay cost is dominated by `sba()` → `kwOf` for every permanent, and by `pendingAnnounce` → `announceNeed` → `legal`, both run after every action. Every client replays on an Undo, and the computers pause.
- **Suspect:** `engine.js` `apply` epilogue (`sba`, `apnapOrder`, quick-resolve loop); `auto.js` `pendingAnnounce`.

### m12 · MINOR (code reading) — Presence isn't restored after a reconnect, so the computers can silently stop in real multiplayer

- **How it fails:**
  - `setPresence` runs only when `meta.status` changes (`main.js:78`), and `onDisconnect(...).remove()` (`net.js:93`) deletes it on any network blip, such as a laptop sleeping or a Wi-Fi change.
  - `isBotDriver` (`store.js:59–67`) picks the lowest present human and, if nobody is present, falls back to the host.
- **Example:** the host has closed their tab, and the remaining player's presence was dropped by a blip. No client drives the computers, and no "paused" banner appears, because `botsPaused` is false. Reloading the page fixes it.
- **Related (code reading):** a person's action that doesn't change anything in `botSig` (`clearPool`, `reorderBlockers`, `landDrop`…) arriving just before a computer move gets that move dropped by the `after` guard. `botCheckProgress` then treats it as "stuck": it either pauses the computer with "The computer got stuck" or bans that card for the turn (`store.js:68–77`).

### m13 · MINOR — The computer gives Lair of the Ashen Idol's chaos Zombies to its opponents

- **Repro:** `repro/bot_targets.test.mjs`.
- **Steps:** a computer rolls chaos on Lair of the Ashen Idol ("any number of target players each create a 2/2 Zombie").
- **Expected:** itself only.
- **Actual:** it targets [0, 1, 2], every player. In `pickTargets`, a non-hostile prompt with `max > 1` takes every option scoring above −40, and opponents score −threat (about −20 to −30).
- **Suspect:** `bot.js:35–64` (`pickTargets`).

### m14 · MINOR — Chaos Mutation still accepts two creatures of the same player (partly fixed)

- **Repro:** `repro/fixes_40k.test.mjs` (Chaos Mutation check).
- **Expected:** the targeting step refuses a second creature from the same controller ("controlled by different players").
- **Actual:** both are accepted. At resolution the second is skipped, with a log line saying why. That beats the previous silent skip, but the player still picked an illegal target.
- **Suspect:** `scripts.js` Chaos Mutation (one `T.creature` group with `max: 4` and no per-controller rule).

### m15 · MINOR — The committed review tests import another person's working copy

- **What happens:**
  - `test/review/common.mjs`, `r_icons.mjs`, `r_stack.test.mjs`, `r_wraith.test.mjs`, `r_longsoak.mjs` and `gen_long_game.mjs` import `/home/claude/bt-work/...`.
  - Run from this repo, they test whatever is in `bt-work`, not this checkout.
  - Missing that folder breaks them.
- **What I did:** in my copy only, I repointed them with sed. All 13 still pass against v2: 64 checks.

### m16 · MINOR — The computer sends a must-attack creature at the wrong player (Knight Rampager, Ravener)

- **Repro:** `repro/bot_mustattack.test.mjs`.
- **Steps:**
  1. A computer's Knight Rampager is told at the beginning of combat to attack Bob: `mustAttack = { p: 1 }`.
  2. Its attack plan already sends Knight Rampager at Cat.
  3. The computer declares `{ Knight Rampager: Cat }`.
- **Expected:** "This creature attacks that player this combat if able", so it attacks Bob.
- **Actual:** the plan's choice wins. Ravener's "target creature attacks target opponent" uses the same path (code reading). Khârn attacking at all works.
- **Suspect:** `bot.js:220–226` (`withRequirements` skips any creature already in the plan: `out[c.iid] != null`).

### c1 · COSMETIC — Phase bar still overlaps at 1280, 1366 and 1440 widths in main phase 1

- **Repro:** `python3 repro/u04_phasebar.py`. See `shots/u04_topbar_1280.png`, `u04_topbar_1366.png` and `crop_phasebar_1280.png` / `crop_phasebar_1440.png`.
- **What's visible:**
  - The gold "Main 1" pill sits over "Begin"/"Draw", and "End cbt" overlaps "Main 2".
  - "Untap" is clipped to "Jntap"/"tap".
  - The nav overflows: scrollWidth 405 > clientWidth 396 at 1280.
  - It's fine at 1600 and 1920, and fine in the draw step at 1440. The extra "Skip to end step" button in main 1 squeezes the nav.
- **Suspect:** `style.css:110–116`. The `.pg` groups shrink while their `.pg-steps` children are `flex-shrink: 0` (`:498`), so the groups overflow into each other.
- **Status:** this was listed as fixed.

### c2 · COSMETIC (code reading) — Computer seats can end up with the same name

- **Steps:** "+ Computer player" in seats 1 and 2 ("Computer", "Computer 2"). Remove seat 1's computer, then add one in seat 3. It's named "Computer 2" again.
- **Suspect:** `main.js:92` (the name comes from the count of current computer seats).

### c3 · COSMETIC (code reading) — Some plane "may" abilities don't ask

- **Cards:**
  - Undercity Reaches "its controller **may** draw a card".
  - Fields of Summer "that player **may** gain 2 life" / "you **may** gain 10 life".
  - Krosa "you **may** add {W}{U}{B}{R}{G}".
- **Actual:** they happen automatically. Usually harmless, but the Undercity draw matters with a near-empty library.
- **Suspect:** `scripts.js:1126,1135,1143`.

---

## Checked and working

### Computer player

- **bot-vs-bot simulations** (`test/engine/botsim.mjs`): 0 problems (no stalls, no script errors, replays identical) in:
  - 2 seats: 30 games
  - 3 seats: 40 games
  - 4 seats: 40 games, then 30 with `MAXTURNS=120`
  - Planechase at 2, 3 and 4 seats: 30, 40 and 30 games
- **Mixed tables** (`repro/mixed_sim.mjs`: a random "person" who casts instants at odd times, makes random attacks and blocks, presses Hold, and sometimes concedes mid-choice): 20 three-seat games and 15 four-seat Planechase games, with 0 problems.
- **In the browser** (`u01`, `u02`):
  - The computers keep or mulligan, play lands, cast, attack and pass.
  - Their moves appear in the log and the Rewind list, with Undo/Rewind available.
  - **Undo** of a computer move pauses the computers ("Paused after an undo…"). The ⏸ "Continue it" button resumes them, and nothing moves while paused.
  - **Hold on** stops the active computer until "I'm ready".
  - **Must-attack:** Khârn attacks, and Knight Rampager attacks when the plan would have left it home. The *target* is wrong when the plan already uses that creature elsewhere (m16), and goad is wrong (m2).
  - **Lobby:** works with 1–3 computers.
  - **Records:** computer seats group as "Computer" (`u07`).
- **isBotDriver and the `after` guard:** reviewed by reading only. A stale computer action is dropped by the engine (`engine.js:936`), and the timer re-checks `seq` before sending.

### Planechase (45 planes)

- Each plane's static, triggered and chaos text was read against its script. Engine checks:
  - `repro/planes.test.mjs`: 34 of 37 pass. The failures are m3, m4 and m5.
  - `repro/planes_notarget.test.mjs`: 17 of 17. Chaos with no legal target leaves the stack cleanly.
  - The repo's `pc.test.mjs`: 59 of 59.
- **Die rolls:**
  - Roll cost {0}, {1}, {2}…; refused outside the active player's main phase or with a non-empty stack.
  - 1/6 planeswalk, 1/6 chaos.
  - The old plane goes to the bottom of the planar deck.
- **Plane abilities:**
  - Counters on planes (Aretopolis, Naar Isle, Mount Keralia, Kilnspire) are shown in the bar.
  - "Away" abilities (Sanctum, Keralia) work, and the Keralia chaos shield works.
  - Aretopolis planeswalks at 10 counters.
- **Turn and play changes:**
  - Otaria's extra turn and its flashback cast from the graveyard (then exiled) work.
  - Naya allows any number of land drops.
  - Akoum flash is offered for enchantments.
  - Llanowar respects summoning sickness.
  - Phoenix Nest gives returned creatures flying, haste and lifelink.
  - The Great Aerie toughness fight, Isle of Vesuva, Murasa (both abilities), Horizon Boughs chaos and Quicksilver Sea's free cast all work.
- **Replay and UI:**
  - Replay determinism holds (botsim replays).
  - The plane bar, roll button ("free" / "pay {1}") and landscape zoom (`shots/u03_*`) display correctly at 1280, 1440 and 1920.
  - Plane bar and roll worked in 4-seat games.

### Fixes from the previous review (verified)

- **Adventures** (`repro/adventure2.test.mjs`, 7 of 7):
  - Swift End → exile → Rider cast from exile → battlefield.
  - Rider dies → bottom of library.
  - Hildibrand dies → Gentleman's Rise from the graveyard → Hildibrand from exile.
  - Mesmeric Glare's mana value filter.
- **Unearth:** the exile replacement works.
- **Keyword abilities:**
  - Unearth and cycling ask before paying nothing or acting outside sorcery timing (`u05`, `shots/u05_unearth_confirm.png`).
  - The batch action gives one Undo for cycling, convoke, delve and ninjutsu (`batch.test.mjs`).
- **Spell copies** (`repro/copies.test.mjs`):
  - Reverberate and Magus Lucea Kane copies aren't cast.
  - They keep X, offer a new target, and leave no stray card behind.
- **Undo:** undoing another player's move asks first and posts a notice (`u08`, `shots/u08_undo_other_confirm.png`).
- **Previous review's tests:** all 13 files (64 checks) pass against v2 once repointed (see m15). They cover:
  - Out of the Tombs
  - concede while choosing
  - Tyranid Prime evolve
  - Canoptek Wraith
  - Datasmith blocking and its distinct second target
  - Nurgle's Rot and New Horizons attaching
  - Vexilus protection against targeting
  - APNAP order and the `moveStack` action
  - Trazyn, Eisenhorn and Drach'Nyen (printed power)
  - Assault Suit (can't be sacrificed, plus control)
  - Horus Heresy III order
  - Genestealer Locus
  - War in Heaven
  - Golden Throne
  - Callidus Assassin
  - Khârn
  - combat (trample, deathtouch, first strike, menace, Hexmark)
- **Mana:** Chromatic Lantern, Toxicrene, New Horizons and Sceptre pay correctly. Overgrowth doesn't (m9).
- **Smaller items:**
  - Bred for the Hunt asks.
  - The miracle badge shows on the drawn card (`shots/u05_miracle_hand.png`).
  - Kill! Maim! Burn! prompts "Choose one or more".
  - The log panel follows only while you're at the bottom, has "Show N earlier lines" and a details toggle.
  - Rewind has tabs for earlier turns.
  - Records are grouped by account.
  - The sign-in failure screen and the judge "Ask again" after 90 s both exist (code reading).
  - The double deal is ignored by the engine and guarded in the UI.
  - The stack panel collapses while you pick targets.
  - Conditional keyword icons are no longer gold for Cid and Kefka.

### Everything else

- **Repo tests:**
  - The engine suites (15 files, 655 checks) all pass.
  - `soak.mjs` (40 FF, 40 Warhammer, 40 mixed quick-mode games) has 0 problems.
  - `v1eq.mjs` replays are all identical.
- **Final Fantasy card sample (deeper this time):** about 60 cards across Counter Blitz, Limit Break, Revival Trance and Scions & Spellcraft were read against Oracle text. Those beyond the findings above match:
  - Tidus, Auron, Gatta and Luzzu, Lord Jyscal, Ixion, Yojimbo, Summoner's Sending, Blitzball Stadium, Lulu, O'aka, Rikku, Valefor, Seymour, Sphere Grid, Tromell, Yuna's Decision, Kimahri, Shelinda, Sin, Wakka, Collective Effort, Farewell, Luminous Broodmoth (tested), Promise of Loyalty, Resourceful Defense, Scholar of New Horizons, Together Forever
  - Cloud, Tifa, Cid, Cloud's Limit Break, Elena, Heidegger, Helitrooper, SOLDIER Military Program, Holy, Avalanche, Cait Sith, Kujata, Meteor, Vincent, Yuffie, Bugenhagen, Lifestream's Blessing, Sephiroth, Aerith, Barret (both), Zack Fair
  - Terra, Celes, Coin of Fate, Cyan, Leo, Espers to Magicite, Falcon, Shadow, Siegfried, Gau, Gogo, Strago and Relm, Umaro, Setzer (Vehicle-only, tested)
  - Y'shtola, G'raha, Champions from Beyond, Good King Mog, Tataru, Thancred, Blue Mage's Cane, Hermes, Emet-Selch
- **Late-game UI:** an ordinary action takes about 0.1–0.2 s at turn 69 with 84 permanents.

## Not covered

- **Real Firebase multiplayer:** two or three browsers, presence, reconnects, and which client drives the computers. M-level computer behaviour was tested locally; m12 comes from reading the code. Signing in was out of scope.
- **The live site, database rules,** a real Judge answer (no API key), and the bug-report screenshot upload.
- **The stale `test/t1–t13.py` browser tests,** which weren't re-run.
- **Every card in all eight decks:** this was a sample, about 60 FF cards plus the previous review's roughly 150. Warhammer cards were only re-checked where a fix touched them.
- **Untested areas:**
  - Phasing (Clever Concealment)
  - Monarch beyond Paliano and Coin of Fate
  - Mobile and touch
  - Distribute and arrange panels at small widths
  - Toast styling: the previous c4 block-refusal toast wasn't re-shot
