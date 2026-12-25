# Expert playtest report (v4 build, branch v3)

Reproductions: `node /home/claude/expert/play/repro.mjs`. My games are saved as action lists in `/home/claude/expert/play/g1..g4.json`.
A trial patch for A1–A4 is in `/home/claude/expert/mana_fix.diff` (applied in `/home/claude/expert/repo2`, all 16 `test/engine/*.test.mjs` files still pass there). It is a sketch, not reviewed.

## A. Rules and card errors

**A1. Filter lands don't work with automatic payment** (people and computers). `autoPayCore` in engine.js drops every source with `payGeneric`.
- Eight lands have no other mana ability: Overflowing Basin, Skycloud Expanse, Sungrass Prairie, Mossfire Valley, Sunscorched Divide, Desolate Mire, Shadowblood Ridge, Darkwater Catacombs. They are in all four FF decks and Forces of the Imperium.
- Repro: Forest + Sungrass Prairie, Duskshell Crawler {1}{G} in hand. `autoPay` returns null and the card doesn't glow. The rules allow it (Forest pays {1}, Prairie gives {G}{W}).
- Game 2, turn 24: the Counter Blitz computer had 5 lands + Sol Ring and held Luminous Broodmoth, Chocobo Knights and Endless Detour, all needing white from the Prairie. It passed.

**A2. Extra mana from Sol Ring, Gilded Lotus etc. vanishes on automatic payment, and payment over-taps.** `payMana` never puts the unspent part in the pool, and `autoPayCore` adds sources without removing ones it no longer needs.
- Repro: Sol Ring alone pays Wayfarer's Bauble {1}. The pool is empty afterwards; it should hold {C}.
- Repro: 2 Swamps + Gilded Lotus, cast Lychguard {2}{B}. All three are tapped (5 mana for 3); Swamp + Lotus is enough.
- Game 1, turn 15: a 6-mana spell took all 8 of my mana. Turn 17: I couldn't cast a 2-drop I had the mana for.
- The dialog also taps a coloured land for {1} with Sol Ring sitting there. Generic costs should use colourless sources first.

**A3. Cards wrongly treated as mana sources.** `manaAbilities` in cards.js reads "Add" inside reminder text and quoted abilities.
- **Pitiless Plunderer sacrifices itself for mana**, from the Treasure reminder text. Game 3, turn 25: the computer lost it paying for Rise of the Dark Realms.
- Toxicrene, Nexos and Summoning Materia tap themselves for mana that belongs to lands or the equipped creature. New Horizons parses the same way (not reproduced on a board).
- Haruspex taps for mana without removing counters.
- Everflowing Chalice with 0 charge counters and Gyre Sage with 0 +1/+1 counters each make 1 mana (`ab.amount || 1` in `manaSources`).

**A4. "Mana you can still make" is too high.** `untappedMana` in able.js adds every ability of a permanent. A Talisman plus a Battlefield Forge counts as 4 (real: 2). In game 4 the Ruinous Powers computer showed 32 with 18 real. This feeds:
- the "You have N mana left" and "Cast X before Y" tips
- the "What am I missing?" prompt
- the computers' X values: X comes out too big, payment fails, and the X spell is skipped

**A5. Five Scions & Spellcraft Equipment have no equip ability**: Dancer's Chakrams, Blue Mage's Cane, Astrologian's Planisphere, Reaper's Scythe, Sage's Nouliths. Their line is "Krishna — Equip {3}" and `activatedAbilities` only matches lines starting with "Equip". Once the Hero dies, a person must use "Attach to…" and pay by hand, and computers never move them.

**A6. Equip ignores shroud.** Tifa wearing Lightning Greaves can still be equipped with Hero's Heirloom. The picker (ui_dialogs.js, Equip), engine resolution and `equipMove` all miss it. Under the rules Greaves go on last.

**A7. Vincent, Vengeful Atoner's "Chaos" trigger fails if he dies in the same combat.** The script reads his current power (0). It should use his last power on the battlefield. Repro R6; also game 4, turn 36.

**A8. Computers can take effects they didn't pay for.** Cloud's Limit Break ("tap the extra mana for that tier yourself") and Launch the Fleet (Strive, "pay by hand"). In 60 recorded games a computer once chose Omnislash (+{3}{W}), and for Launch the Fleet it can pick up to ten targets. Nothing in bot.js taps the extra mana (from reading the code; I didn't check those two casts' payments). Limit it to what it has paid for, or charge it.

**Minor**
- SOLDIER Military Program with both modes: the Soldier picker includes an unnamed entry ("?" in my driver) for the token just made.
- Lethal Scheme logs the convoke/connive reminder when nothing convoked.
- Dispatch asks "Tap which creature?" even with metalcraft. It should say "Tap and exile". In one case the log read "exiles a card" without naming it.
- An `endTurn` action sent after attackers are declared skips blocks. No button does this today; worth guarding in the engine.

## B. Computer play, worst first

**B1. It picks the wrong side of a choice** (`answerDecision`, `pickTargets`). All reproduced in repro.mjs:

| Card | What the computer does | Fix |
|---|---|---|
| Archfiend of Depravity | "Keep up to two": keeps none, loses its whole board (9 of 9 times) | Prompts with "to keep" or "you keep": take the best, up to max. Test before `BAD_PICK`, which matches "sacrificed" |
| Promise of Loyalty | Keeps its worst creature | Same |
| Tragic Arrogance | Lets opponents keep their best creature | "choose X's … to keep" for an opponent: least valuable |
| Crux of Fate | Always "Destroy all Dragon creatures" (10 of 10), usually a blank | Score each mode by value destroyed, theirs minus own |
| Austere Command | Always artifacts + enchantments | Same scoring, best two |
| Endless Detour | Puts its own permanent, even its commander, on its library (5 of 5) | Mark the prompt hostile |
| Summon: Valefor II–IV | Taps and stuns itself (5 of 5) | `HOSTILE` needs `\btap\b`, not "tap target/which" |
| Sage's Nouliths | "Untap which" matches "tap which", so it picks its least valuable attacker | Same word boundary |
| Yuna, Blitzball Stadium, Launch the Fleet, Together Forever, Orochi Colony | Sometimes gives counters or bonuses to opponents' creatures (once 12 counters) | For friendly effects, never pick an opponent's permanent unless the minimum forces it; the -40 cutoff is too loose |
| Fandaniel | Never sacrifices, takes up to 12 | Sacrifice when the life loss is worth more than its cheapest creature |
| Sanctum of Serra | Always sets life to 20 | Only below 20 |
| G'raha Tia | Never pays life for a big Hero | Pay when 15+ life remains |
| Scry / surveil | Always keeps on top | Bottom lands at 6+ lands, and 6-drops at 3 or fewer |

**B2. It attacks into obvious double-blocks** (`planAttack`: `safe` checks one blocker at a time). I double-blocked and killed or traded for a Crawler, a Seeker, a Dark Apostle, The Red Terror and Abaddon (several times). In game 2, Abaddon also ran into an untapped Reaver Titan I could crew.
- Rule: an attacker is safe only if it survives the two best blockers together, or trades up. Require this for commanders in every style unless the attack is lethal. Count Vehicles that can be crewed as blockers.
- When it is double-blocked, choose the damage split (kill the best creature it can) instead of following the order the blocks were listed.

**B3. Mana goes unused** (A1, A4, `castOptions`). In 120 three-player games a computer ended about 14% of its turns with a filter land untapped and a spell that mana might cover. With my trial patch: about 5%, unused mana per turn down from about 1.6 to 1.2, first commander about 0.3 rounds earlier.

**B4. Main mechanics never used.** bot.js has no squad, kicker, convoke, delve, overload, blitz or foretell. 39 squad creatures cast, 0 with squad paid. Add squad first (all spare mana into copies), then Vandalblast overload and Rite of Replication kicked at 9.

**B5. Sequencing** (`castOptions` score is mostly mana value; `landToPlay`)
- Mana rocks come last. In the first six rounds, 246 of 1,217 other casts left a castable rock in hand. In game 4 the Necron computer held Arcane Signet from turn 4 to turn 33, mostly on 3–4 lands. Rule: up to round 6, a rock scores above anything that still fits after it; Sol Ring always first.
- Tapped lands: 181 times it played an untapped land with nothing to cast and kept a tapped one. Play the tapped land when nothing becomes castable.
- Equipment: cast it and pay to equip before adding another creature, if that gives an attack trigger (Cloud with Mask of Memory, game 1).
- Abaddon: attack first, then cast in main 2 for cascade.
- Past in Flames: 4 of 13 casts had no instant or sorcery in the graveyard. Require one it can pay for.

**B6. It wipes its own winning board** (`castOptions`, `WIPE`: "them" adds up all opponents).
- Game 4: the aggressive computer twice cast Decree of Pain over its own board, the second time destroying Lord of Change and Be'lakor with me at 12 life.
- In 80 four-player games, 31 of 244 casts matching `WIPE` came when its creatures were worth at least as much as any single opponent's. A few of those are one-sided or misclassified.
- Rule: compare with the strongest single opponent, count only creatures that would die, and don't wipe when it has lethal next turn.
- `WIPE` also matches Lethal Scheme, Inspiring Call and Collective Effort through "each creature". Match on what is destroyed.

**B7. It misses kills in multiplayer** (`planAttack`: the "everything" swing requires `os.length === 1`). In 3-player games it passed up 12 of 192 attacks our own "knock them out" tip had found. Example: 19 damage past the blockers of a player at 13, and all eight attackers went at someone else. Drop the condition and pick the kill that leaves it safest.

**B8. Target choice**
- Aggressive stays on the last player it hit even when another is nearly dead with no blockers (`grudge`). Game 4, turn 46: it hit me at 12 instead of an empty board at 7. Re-pick each turn: anyone it can kill in two turns first.
- "Any target" damage usually goes to a player's face, because `threat` outweighs creature values, and "damage equal to its power" gets no kill bonus. Prefer a creature worth 8+ that dies.

**B9. Mulligans and discards**
- It keeps any 2-land hand. One computer kept 2 Swamps with Gilded Lotus, Skorpekh Destroyer and Sautekh Immortal, and never played a third land before it died in round 7. With the free mulligan, keep 2 lands only with two plays costing 2 or less.
- Discarding to seven throws lands first, even on 1–3 lands, and Three Visits while stuck on two (`leastValuable`). Under five lands, discard the most expensive card.

**B10. Small wastes**
- It attacks with 1-power utility creatures (Strago and Relm) instead of using their {T} ability.
- Tidus should move his counter onto Fathom Mage when it's there.
- Roll the Kilnspire District die before spending mana.

**Styles.** They do feel different, and none is careless on purpose. Aggressive doesn't yet win or hit harder than normal at 3–4 seats, probably because of B2 and B8.

| 3 seats, 120 games | Timid | Normal | Aggressive |
|---|---|---|---|
| Attacked, of turns it could | 59% | 75% | 80% |
| Combat damage per turn | 2.5 | 3.4 | 3.0 |
| Cards in hand at end of turn | 5.1 | 4.9 | 5.2 |
| Win rate | 29% | 38% | 32% |

Win rates, timid/normal/aggressive: 2 seats (60 games) 40/53/58%; 4 seats with Planechase (60 games) 30/21/23%.

## C. Tips

| Tip | Verdict |
|---|---|
| lethal | Keep; the best one. It ignores attack triggers (Reaver Titan's 5) |
| danger | Keep. Right each time I saw it |
| block, blockcmd | Keep |
| counter | Keep, but only for spells of mana value 4+ or ones aimed at you. It offered a 6-mana counter for Harrow |
| trig | Keep, once per card per game. By turn 20 it repeats what you know |
| first | Fix before release. It used the wrong mana count (A4) in games 3 and 4, and it says "Cast Archmage Emeritus before Crux of Fate", which kills Emeritus. Skip board wipes and counterspells, and check both are payable. Wording: "Cast Archmage Emeritus first: you'll draw a card when you cast Rite of Replication." |
| free | Mostly noise: usually the player just has no untapped creatures. Replace with "Dan has no untapped creatures. You can hit them for up to 12." Otherwise only for 4+ power |
| cast | Keep once A4 is fixed. Leave out counterspells and protection you'd hold |
| land | Keep. Wrong on Naya. Also show it when Skip is clicked; Skip jumps past main 2, where it appears |
| use | Keep, but say when it's worth it, not only that it exists |

Add:
- "Naya: you can play any number of lands this turn. You have 2 more." (I missed this.)
- "Bob's Kimahri has deathtouch and can block Cloud." Shown while choosing attackers, for your commander or best creature. (I lost Cloud to this.)
- "The plane is now Onakke Catacomb: all creatures have deathtouch."
- "You can crew Reaver Titan (tap 4 power) and block with it."
- "You can foretell Ultimate Magic: Holy for {2} and cast it on a later turn."
- "One more hit from Y'shtola knocks Cat out (12 of 21 commander damage, she hits for 9)."
- "Put Lightning Greaves on last: nothing else can be equipped to a creature with shroud."

## D. Usability (1440x900)

Whose turn it is, what is on the stack, and who attacks whom are all clear. The log reads well.
1. **No natural moment to respond to a computer after blocks or at its end step.** It moves on by itself; you must press Hold on in time. I needed it for Greyfax's ability. Let people set "Wait for me after blocks" and "Wait for me at end of turn".
2. The payment window can't change which lands tap; the only choice is paying it all by hand. Make each "Will tap" chip clickable.
3. "Computer" and "Computer 2" are hard to tell apart in the log. Name them by commander: "Abaddon (aggressive)".
4. The block panel says "You're being attacked by 1" (creatures or damage?) and asks you to click a creature when you have none. Say "1 attacker, 1 damage. You have no creatures that can block."
5. The TURN badge is cut off on opponents' plates ("TUI", "T").
6. The stack panel shows "by hand" on an ordinary creature (Incubation Druid), which reads as if you must do something.
7. The stack window covers the middle of both boards. Remember "Move to side" once chosen.

## E. Enhancements, best value for effort first

1. **Let the computer play a seat for a while**, then hand it back. Someone steps away and the game goes on; seats already support computers.
2. **"Since your last turn" recap** at the start of your turn: what entered, what you lost, life changes. A 4-player round is long and the log is line by line.
3. **Response stops** (D1).
4. **Rematch and random decks**: same people, one click, "deal random decks, not last game's". Suits eight decks twice a week.
5. **Copyable game summary** for the group chat: winner, turns, who knocked out whom, biggest hit.
6. **"Can hit you for N" on each opponent's plate**, using the danger tip's math.

## F. What I played and measured

| Game | Me | Against | Result |
|---|---|---|---|
| 1 | Necron Dynasties | Limit Break (aggressive) | Won, turn 19 |
| 2 | Forces of the Imperium | Counter Blitz (timid), Ruinous Powers (aggressive) | Won, turn 40 |
| 3 | Scions & Spellcraft | Tyranid Swarm (normal), Revival Trance (timid) | Won, turn 31 |
| 4, Planechase | Limit Break | Ruinous Powers (aggressive), Counter Blitz (normal), Necron (timid) | Won, turn 61 |

**Don't read the wins as a measure of difficulty.**
- In games 1 and 2 and the first part of game 3, my driver usually ended the turn straight after I attacked, which skipped the computers' blocks. I fixed it in game 3, turn 23.
- I used undo a few times to correct my own input and one or two lines of play. I also missed a draw in game 3.
- Game 4 had normal blocks and was close: I was at 3 life when I won.

**Computer-only games:**
- Statistics came from 240 games on the original code (120 three-player, 60 two-player, 60 four-player with Planechase) and 120 on the trial patch.
- 60 more recorded every choice, and 80 four-player games covered wipes, mana rocks, squad and lands.
- I printed logs for three games and read parts of them, not ten in full. The patterns above come mainly from the recorded choices and counts.
- No game got stuck in the statistics runs.

**Browser:** about four rounds against two computers, driven by script rather than by hand, plus set-up boards for the menus, payment window and attack step. I didn't test "What am I missing?" (it needs the API).
