# Recheck of dd71bb3 (branch v3)

Repros: `cd /home/claude/review5/repro && node <file>`. Oracle: `NOAURA=1 node oracle.mjs 12000 7`.
Fix 1 below is not tried; the fix for 3 is applied and tested in `/home/claude/review5/repo_fix`.

## Problems, worst first

### Major
1. **The new "same move" guard pauses healthy computers** (new). `store.js:101-104`. It counts a move when it is *planned*, not when it is made, and `pass` doesn't reset it. Repros use the real store.js: `store/build.mjs`, then `store/stuck.mjs bred` and `store/stuck.mjs clicks`.
   - `bred`: seven creatures hit with Bred for the Hunt out. The computer answers "draw a card?" yes five times, and the sixth pauses the game with "got stuck". Reconnaissance Mission has the same per-hit question.
   - `clicks`: a person presses a life button six times while the computer is thinking. Each click re-plans the same move, so it pauses.
   - 60 computer-only games never hit it, so the simulators won't show it.
   - Fix: count in `botCheckProgress` (only moves that were applied), and put the decision or top stack item id in the key, or leave out `choose`/`announce`.
2. **Big Score or Laughing Mad with an empty hand is lost for good** (new). `auto.js:287` returns before the spell is put away. `last.mjs`: the card stays in zone "stack", in no pile, for the rest of the game. The table also invites it: the card glows and the tip says "You have 4 mana left and can still cast Big Score" (`misc.mjs`).
   - Fix: on `costUnpaid`, call `E.spellAway` for spells; in `canPlayNow`/`castWorks`, refuse when the discard can't be paid.
3. **Autopay still says no to payable spells with three-mana sources** (old, same area as A1/A2). `engine.js:1366` sets `spare` on the wrong source; and with Sceptre of Eternal Glory the 1-mana ability is taken before the 3-mana one. `pay_missed.mjs`:
   - 2 Swamps + Myriad Landscape + Gilded Lotus can't cast The War in Heaven {3}{B}{B}{B}.
   - 3 Swamps + Sceptre can't cast Trazyn {4}{B}{B} or Caged Sun {6}.
   - No glow, the computer passes, yet "mana left" says 6. Affects Gilded Lotus, Sceptre, Coveted Jewel, Incubation Druid.
   - Fix: keep the pushed entry in a variable and set `spare` on it; break ties in both sorts with `|| b.amount - a.amount`. With both, wrong "no" answers went from 12 to 0 in 12,000 boards and the engine tests pass.

### Minor
4. **Copying Launch the Fleet charges Strive again** (new). `auto.js:522` clears the targets, so `onTargets` runs for the copy. `misc.mjs`: original with 3 targets, copy limited to 1. Fix: skip `max`/`onTargets` when `it.copy`, and cap at the original's number of targets.
5. **Leftover mana from "any one color" sources is always white** (new effect). `engine.js:1376`. Mono-black Gilded Lotus paying {2} leaves {W}, which can't pay {B} (`misc.mjs`). Fix: prefer a color in the commander's identity or the hand.
6. **Three filter lands is the limit** (new). `engine.js:1313` depth 3. Forest + 4 filter lands makes 5 mana but {3}{G}{W} is refused (`misc.mjs`). Fix: depth 5; time allows it.
7. **Six hybrid filter lands are modelled wrong** (old): Flooded Grove, Fire-Lit Thicket, Rugged Prairie, Fetid Heath, Graven Cairns, Sunken Ruins. Flooded Grove alone pays {G} (illegal); Forest + Flooded Grove can't pay {U}{U} (legal). `cards.js:93` only reads numeric costs.
8. **Tapping a filter land by hand gives {G}{G} for nothing** (old). `ui_dialogs.js:151-158` ignores the {1} and the second color.
9. **Games in progress can replay differently after this update.** 3 of 30 games recorded on the previous commit diverged (`oldlogs.mjs`). I did not trace each one; one is at a Treasure-making spell. Finish or restart open games before deploying.
10. **`test/browser/w7.py` now fails** one check: it looks for "Computer" in the log, and seats are now named "Abaddon the Despoiler (CPU)". Test only.

## Question 1: is each finding fixed?
**review4:** M1-M8 and M10 fixed (M10 by reading the CSS). M9 fixed except problem 2. Minor 1-9 and 12 fixed. Minor 10 fixed by reading. Minor 11 replaced by the guard in problem 1. Cosmetic 1 fixed by reading; cosmetic 3's pycache is gone; cosmetic 2 not checked.

**Playtest A:** A1 fixed for the eight lands (limit in 6). A2 partly: leftovers are kept and exact, but it still taps an unneeded source in about 0.6% of payments (30 of 5,260), and 3 and 5 apply. A3-A8 fixed (A7 by reading). Minor: Dispatch prompt fixed; Lethal Scheme's reminder and `endTurn` skipping blocks are not (`soldier.mjs`); SOLDIER's unnamed entry not checked.

**Playtest B:** B1, B2, B6, B7, B8 fixed. B3 mostly (problem 3). B4 squad, kicker, multikicker and overload work; the rest was left on purpose. B5 partly: rocks, tapped lands and Past in Flames done; Abaddon-first and equipment-before-creature not. B9 fixed by reading. B10 not done, except that the free planar roll comes before spells.

**Playtest C:** done except: no "the plane is now..." tip; the land tip doesn't appear on Skip when something is still castable; `use` still only says the ability exists; `first` compares total mana, not colors (no wrong tip found).

**Playtest D:** 3, 4, 5, 6 done (5 and 6 by reading). 1 and 2 left on purpose. 7 (remember "Move to side") not in this commit.

## Checked and sound
- Payment: 12,000 random boards without land Auras: no wrong "yes", leftovers exact, nothing tapped by checking. With Overgrowth or New Horizons (Tyranid Swarm) there are further wrong "no" answers and one lost leftover mana.
- Time: under 5 ms on every real deck with up to 26 mana sources; 150 ms on an artificial 19-land worst case.
- The pool empties at each step; replays match; actions without `left` pay as before.
- Copies: four copied creatures that trigger on dying still trigger, then become themselves; a commander copy returns as itself.
- `damageOrder` doesn't loop when a blocker is gone. Squad, kicker, multikicker and overload are paid correctly.
- Tests: every file in test/engine and test/review4 passes. botsim 60 games (3 seats) and 30 games (4 seats, Planechase, 10 finished within the turn limit): 0 problems. tipsim: 0 problems. v4.py passes.

## Not covered
Counterspells and savers in long exchanges, Gogo until end of turn, Kefka or cascade casting Big Score, goaded creatures with a vow counter or Assault Suit, mulligan and discard choices by running them, the attack bar in a browser, two browsers at once, test/review to review3, soak, v1eq.
