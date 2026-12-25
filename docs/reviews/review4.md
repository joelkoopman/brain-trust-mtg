# Brain Trust MTG, fourth independent review (branch v3, HEAD 5e31a0d)

**Counts:** 0 blocker · 10 major · 12 minor · 3 cosmetic.
Run reproductions with `cd /home/claude/review4/repro && node <file>`. `✗` lines are the defects. "Code reading" is marked where there is no reproduction.
"New" = introduced by 5e31a0d. "Old" = the code was there before.

## Major

### M1. Targets chosen for the 3rd or 4th player are lost on the live site (old; Firebase only)
- **Where:** `auto.js:179` (`Array.isArray(a.tg) ? a.tg : []`), written by `net.js` `push`.
- **What happens:** the Realtime Database drops empty lists. `tg: [[],[],[x]]` comes back as the object `{2:[x]}`, so the engine reads it as "no targets". The spell or ability then does nothing, without an error.
- **Affected:** abilities with one optional target per player in 3 or 4 player games when the first groups are left empty: Chaos Mutation, Sepulchral Primordial, The Horus Heresy I, Cloud's Limit Break (Blade Beam).
- **Expected:** the chosen target is kept.
- **Repro:** `fb_roundtrip.mjs`. It uses the real Firebase SDK offline with a made-up project; nothing goes over the network. Local mode (`?local=1`) and every existing test skip this step, so they can't see it.
- **Fix:** in `announce`, accept both shapes: `const chosen = Array.isArray(a.tg) ? a.tg : Object.assign([], a.tg || {})`. Better, also normalise in one place, and add a test that puts actions through the same conversion (`rtdb()` in `repro/store/sim.mjs`).

### M2. The computer's defensive removal hits the wrong creature (new)
- **Where:** `bot.js:261` `defendMove` decides on the best attacker, but the target is picked later by `pickTargets` (`bot.js:49`), which takes the most valuable creature anywhere.
- **Repro:** `bot_targets2.mjs`. At 5 life, facing a 5-power attacker, it casts Path to Exile, exiles a third player's idle creature, and dies.
- **Expected:** it removes the attacker.
- **Fix:** in `pickTargets`, during the blockers step with this player attacked, score creatures attacking `p` far above others for hostile prompts.

### M3. The computer's counterspell can hit a different spell than the one it judged (new)
- **Where:** `bot.js:239` `respondMove` judges the top of the stack; `pickTargets` scores all opposing spells 20, so the first (bottom) one wins.
- **Repro:** `bot_targets2.mjs`. Farewell is cast on top of Rampant Growth; it casts An Offer You Can't Refuse at Rampant Growth.
- **Fix:** score spells with `spellThreat`, or prefer the topmost.

### M4. The computer can cast an exiled creature from exile for the rest of the game (new)
- **Where:** `bot.js:195` trusts `onAdventure`; `engine.js:830` sets it and nothing ever clears it.
- **Repro:** `bot_choices.mjs`. Swift End, then Murderous Rider, then Path to Exile on Rider: the computer casts Rider from exile again.
- **Fix:** clear `onAdventure` in `move()` on every zone change (it is set after the move to exile).

### M5. The computer gets extra costs for free (the free Omnislash is new; the free Strive looks old)
- **Where:** `bot.js:102` (modes) and `bot.js:97` (targets). `scripts.js:706` and `:1061` tell the player to tap the extra mana by hand; the computer never does.
- **Repro:** `bot_choices.mjs`: Cloud's Limit Break with two lands gives Omnislash (+{3}{W}), destroying all tapped creatures. `misc2.mjs`: Launch the Fleet with one land targets four creatures (should cost {W}{3}).
- **Fix:** have those scripts charge with `payGeneric`/`mayPay` for everyone, or limit the computer to what it can pay.

### M6. The computer throws away its own board or its own life on some questions (mostly old; breaks "all styles play carefully")
- **Where:** `bot.js:84` `BAD_PICK` and `bot.js:118-131`.
- **Repro:** `bot_choices.mjs`, `misc2.mjs`:
  - Archfiend of Depravity "choose up to two creatures to keep (the rest are sacrificed)": keeps **none**.
  - Promise of Loyalty "choose the creature you keep": keeps its **worst**.
  - Fandaniel "sacrifice a creature, or lose N life": takes a lethal loss with a creature available.
  - Snort at 4 life: says yes with seven cards in hand, takes 5 damage, dies. Even at high life it discards more than it draws.
  - Anrakyr at 6 life: pays 6 life and dies.
  - Sanctum of Serra "life total become 20?": says yes at 40 life.
  - Fell the Mighty: names the biggest creature, so little or nothing dies.
- **Fix:** test for "keep" before `BAD_PICK`; compare any life cost or damage with its life; answer the life-20 question by current life; pick the smallest useful creature for Fell the Mighty.

### M7. The computer never casts Reanimate, Beacon of Unrest or Nurgle's Conscription (new)
- **Where:** `bot.js:170` `REMOVAL` matches "put target creature card", then `bot.js:212` values graveyard cards at 0 and skips the spell.
- **Repro:** `dbg.mjs` (Reanimate, Swamps, a target in a graveyard: it passes the turn). `castcount.mjs`: 0 casts of all three in 60 four-player games.
- **Fix:** exclude "card" (`(?:creature|permanent)(?! card)`). When Reanimate works again, also check the life it costs.

### M8. A creature that became a copy stays a copy in the hand, graveyard and library (old)
- **Where:** `engine.js:180-196`: `copyOf`/`copyExcept` are only reset on entering the battlefield.
- **Repro:** `misc.mjs`. Altered Ego copies Hellkite Tyrant, is returned to hand, and is Hellkite Tyrant in hand (name, cost, text). Kimahri in the graveyard keeps the copied mana value. By the same code: Callidus Assassin, Sculpting Steel, and Gogo if it dies while copying.
- **Fix:** in `move()`, for non-tokens leaving the battlefield, clear `copyOf`, `copyExcept`, `copyEot`, `origCopyOf` (after the leave triggers have read them).

### M9. Big Score and Laughing Mad never ask for the discard (old; people and computers)
- **Where:** `scripts.js:681` and `:667` have no `cost`. The cast dialog hides its "handle extra costs by hand" note because the cards count as scripted (`ui_dialogs.js:93`).
- **Repro:** `bot_choices.mjs`: hand ends one card too large, with no prompt or reminder. Flashback on Laughing Mad is the same.
- **Fix:** add a `cost` like Key to the City's (`discardCost`).

### M10. The attack and block bar covers the tips line exactly when attack and block tips show (new)
- **Where:** `style.css:282` (`.combatbar { bottom: 10px }`) against `style.css:513` (`.tipline`, 24 px at the bottom of the same area). `.decision` (`:402`) overlaps it too.
- **Repro:** `tip_hidden.py`, `shots/tip_hidden_1440.png`. "You have enough to knock Computer out…" is 87% covered at 1280, 79% at 1440 and 55% at 1920, and its ✕ can't be clicked at any of them.
- **Fix:** give `.combatbar` and `.decision` `bottom: 40px`, or put the tip inside the combat bar.

## Minor

1. **Temple of the False God and Spire of Industry ignore their conditions (old).** `engine.js:1249`. Temple makes {C}{C} with one land; Spire makes colors with no artifact and never costs 1 life. This feeds autopay, the computers, tips and the advisor's mana count. `misc.mjs`, `tips_test.mjs`. Fix: conditions in `manaAbilitiesOf`, as Sceptre of Eternal Glory has.
2. **Conqueror's Flail is ignored (new effect).** `bot.js:239`, `:261`, `tips.js:51`. Computers cast counterspells on the Flail owner's turn, and people get "You can counter…". `bot_choices.mjs`, `tips_test.mjs`.
3. **"You can counter Altered Ego" (new).** `tips.js:51-57` lacks the "can't be countered" check that `bot.js:242` has. `tips_test.mjs`.
4. **Tips to cast a counterspell at nothing (new).** `tips.js:47` `castable` doesn't check targets: "You have 3 mana left and can still cast An Offer You Can't Refuse" with an empty stack. The advisor prompt marks it "[can play now]" too. `bot_targets2.mjs`. Fix: also require `!A.targetProblem(...)`.
5. **Lethal tip counts creatures that can't attack that player (new).** `tips.js:14`, vow counters (Promise of Loyalty). `bot_targets2.mjs`. Assault Suit looks the same (code reading).
6. **The computer attacks an Assault Suit's controller (old).** `planAttack` doesn't check it and the engine accepts it. `misc3.mjs`. People get a warning.
7. **The computer "trades" into first strike (partly new).** `bot.js:397` `kills` ignores that a first striker kills the blocker first. `bot_targets2.mjs`: its 3/3 blocks a 4/3 first striker and just dies.
8. **Fighting ignores lifelink (old).** `auto.js:465` deals damage directly, without `lifelinkGain` or `noteDamage`. `misc2.mjs`: Mawloc fights Triumph of Saint Katherine, 0 life gained instead of 5.
9. **Inquisitorial Rosette's token enters tapped (old).** `scripts.js:1104`. The card says only "attacking". `misc2.mjs`.
10. **If a computer's move throws or its save fails, the computers stop with no message (old; code reading).** `store.js` `botTick`: a caught exception leaves no timer, and a rejected `await this.send` leaves no timer either. Fix: catch both, then retry or pause with the usual banner.
11. **"Computer got stuck" detection is skipped on a slow connection (old; code reading).** `store.js:104-107`: `botLast` is set only after the server confirms. If that takes longer than the next move, a no-effect move could repeat without being caught.
12. **Problem reports can include the private advice (new; code reading).** The screenshot in `ui_report.js:35` hides only the dialog, so tips and the "What am I missing?" answer go to the shared `reports` data. The hand was already in it. Fix: hide `.tipline` for the shot.

## Cosmetic

1. `ui_judge.js:42` skips names of three letters or fewer, so Gau's and Mog's card text is missing from the advisor prompt when they're in hand (`bigboard.mjs`: 12 of 450 positions had a card missing; the cause is code reading).
2. At 1280 with "Continue it" showing, the phase bar clips "Untap" and "Clean" (`shots/ui4p_1280.png`).
3. `test/browser/v4.py` "opponents' hands are not sent" fails at random because it searches for land names that also occur in card text; there is no real leak (see below). `test/browser/__pycache__` is committed.

## The Lair of the Ashen Idol lead
**I could not reproduce a stall, and I did not find the cause.**
- The real `store.js` over a simulated database (latency 20 ms to 4 s, 1 to 2 people, 1 to 3 computers, mostly Planechase): 310 games, no stall, no false "computer got stuck" pause.
- 15 full Planechase games in Chrome (1 scripted person, 2 computers, timers 10x faster): none stopped.
- `w8.py` run once: passed.
- By reading: a dropped move raises `seq` and the next tick retries; `botTick` always runs last after an action, so its timer is the newest; the Lair trigger needs a Continue from **everyone**, including the person.
- `w8.py` prints only the last 12 log lines, so a run that ends while the person's Continue is pending looks like a stop at "targets Computer 2". That fits what was seen, but in a simulation its 200-poll limit was never reached (longest 105), so it is a guess.
- The only code paths found that really stop the computers are in minor 10. If it happens again, save the console errors and `st.passes`.

## Checked and found sound
- **No leaks:** in 2,696 positions (2 to 4 players, with and without Planechase), changing every hidden card left the tips and the advisor prompt identical (`leak.mjs`). Nothing in the tips or advisor code writes to Firebase.
- **Life:** combat lifelink adds once and is logged once; Plague Drone turns the gain into a loss with no lifelink line; first strike and regular damage are separate passes. These were read, and the combat case is covered by `v4.test.mjs`.
- **Tips speed:** average 13 ms, slowest 77 ms. No errors with automation off.
- **Existing tests:** every engine and review `.test.mjs` file passes. botsim: 130 games (2, 3 and 4 seats, mixed styles, Planechase for 2 and 4), 0 problems, replays identical. Wins by style in the 3-seat run: timid 21, normal 19, aggressive 19.
- **Two browsers:** in 12 simulated two-person games both saw the actions in the same order, and each one's state matched a clean replay of its actions (`store/diverge.mjs`; 7 runs were cut off with one last action still in flight).
- **New UI** looked right at 1280x720, 1440x900 and 1920x1080 apart from M10 and cosmetic 2.

## Coverage
- **Read line by line:** bot.js, able.js, tips.js, ui_tips.js, ui_judge.js, store.js, net.js, engine.js, auto.js, cards.js, and the 5e31a0d diff except its CSS.
- **Scripts against Oracle text:** Counter Blitz, Limit Break and Revival Trance nearly in full, about half of Scions & Spellcraft, and the longer scripts of the four Warhammer decks. Well over 80 cards.
- **Partly read:** main.js, ui_table.js, ui_auto.js, ui_dialogs.js, ui_report.js, style.css (only the rules for the new UI).
- **Not covered:** the 45 plane scripts beyond a few; short Warhammer scripts; the rest of Scions; ui_kw.js, ui_parts.js, most of ui_helper.js; the live site, the real database and its rules; real answers from Claude; undo/rewind of life changes beyond the existing checkpoint design (not separately tested); soak, v1eq and mixed_sim were not rerun.
