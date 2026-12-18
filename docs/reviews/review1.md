# Brain Trust MTG — independent QA review

Reviewed: branch `v2` at `a3fb56a`. `main` (`d630726`) has the same code. The committed `dist/` also has the latest Forces of the Imperium scripts.
All testing used a copy at `/home/claude/review/repo`. Nothing in `/home/claude/brain-trust-mtg` was changed.

**Counts:** 1 blocker · 14 major · 22 minor · 5 cosmetic

## How to run the reproductions

- **Engine checks:** `cd /home/claude/review/repro && node <file>.test.mjs`
  - Each check is written as the rules-correct expectation. A `✗` line means the bug reproduces.
  - They import the engine from `/home/claude/review/repo`, which is identical to v2.
- **Browser scripts (`r01`–`r15 *.py`):**
  - Need `cd /home/claude/review/repo/app && python3 -m http.server 8766`.
  - Use a copy of the playtest driver (`repro/drv.py`) plus extra helpers in `repro/rv.py`.
  - Screenshots go to `/home/claude/review/shots`.
- **Long games:** `node r_longsoak.mjs <n> <start> <maxTurns>` plays random 3-player games to completion.

---

## Findings (most severe first)

### B1 · BLOCKER — Casting the creature half of an adventure card puts it in the graveyard (and Hildibrand as commander can never resolve)

- **Repro (UI):** `repro/r12_adventure_ui.py`.
  1. Scions & Spellcraft, main phase, 6 lands.
  2. Hand → Murderous Rider → **Cast…** (the default option, "Cast") → **Pay & cast**.
  3. Everyone clicks Continue.
  4. Log: "Murderous Rider resolves". The card is in the graveyard.
- **Repro (engine):** `repro/r_adventure.test.mjs`. Covers Murderous Rider, Hypnotic Sprite, and Hildibrand chosen as commander.
  - Hildibrand goes to the graveyard, is redirected to the command zone, and commander tax goes up each time.
- **Expected:** the creature enters the battlefield.
- **Actual:** it goes to the graveyard. Hildibrand Manderville is one of the deck's legend options, so picking him as commander makes the deck unplayable.
- **Suspect:**
  - `ui_dialogs.js:20`: `castOptions` always sends `face: 0` for the normal cast of an adventure card.
  - `engine.js:683` `spellIsPermanent`: `if (face) return false` treats any face, including face 0 (the creature), as non-permanent.
  - The existing tests only cast `face: 1` (the adventure half), so this was never exercised.

### M1 · MAJOR — Unearth: the unearthed creature isn't exiled when it leaves, and the "exile at end step" flag sticks to the card

- **Repro:** `repro/r_unearth.test.mjs`.
  1. Unearth Royal Warden, then destroy it → graveyard. Expected: exile.
  2. Unearth Lokhust Heavy Destroyer and sacrifice it to its own edict → graveyard.
  3. Unearth Flayed One, it dies, return it normally → it is still exiled at the next end step.
- **Expected:** "Exile it … if it would leave the battlefield." A normally returned creature should not be exiled at end of turn.
- **Actual:** the creature goes back to the graveyard and can be unearthed again every turn. This is the Necron deck's core mechanic. The `exileEot` flag survives zone changes.
- **Suspect:**
  - `engine.js:918` sets `exileEot` and haste only.
  - `move()` (`engine.js:152`) has no leave-the-battlefield → exile replacement.
  - `leaveBattlefield` (`engine.js:217`) doesn't clear `exileEot`.
  - The same applies to Ghost Ark's granted unearth, which uses the same path.

### M2 · MAJOR — Unearth, cycling, foretell and ninjutsu happen for free when you can't pay, with no warning; unearth has no sorcery-speed check

- **Repro (UI):** `repro/r04_cast_necron.py` part 1 — Royal Warden in the graveyard, 0 lands → graveyard → **Unearth {3}{B}** → it returns with its two Warriors.
- **Repro (UI):** `repro/r05_cast_ruinous_forces.py` — tap every land → Decree of Pain → **Cycling {3}{B}{B}** → card cycled, a card drawn, and the "-2/-2" cycled trigger resolved.
- **Expected:** refuse, or warn "not enough mana — do it anyway?" like the cast dialog does. Unearth should be offered only at sorcery speed.
- **Actual:** the action is sent with `pay: undefined`, so nothing is tapped. The graveyard menu also offers Unearth on other players' turns.
- **Suspect:** `ui_dialogs.js:171–186` (`keywordAbility`): `autoPay(...)` is computed, and a `null` result is silently ignored.

### M3 · MAJOR — Spell copies (Reverberate, Tzaangor Shaman) are treated as cast spells and lose X and modes

- **Repro:** `repro/r_40k_b.test.mjs`, checks 1–2.
  1. With The Lost and the Damned and Pink Horror out, Reverberate copying Bile Blight makes a Spawn and an extra Pink Horror trigger.
  2. Reverberate on Let the Galaxy Burn (X=3): the copy deals 2 instead of 5, and the copy cascades again.
- **Expected:** a copy isn't cast. No cast triggers, no cascade, no spell count. It copies X and the chosen modes; only targets may change.
- **Actual:** `castCopy` makes a token "card" in exile and calls `castSpell`. That fires every cast trigger: cascade, castNotFromHand (Keeper of Secrets, Lost and the Damned, Poxwalkers), castInstantSorcery (Pink Horror, Exalted Flamer), and the spells-cast count (Noise Marine). It also re-announces X and modes.
- **Suspect:** `auto.js:453` `castCopy(name)`.

### M4 · MAJOR — Out of the Tombs doesn't replace drawing from an empty library: the Necron player just loses

- **Repro:** `repro/r_40k_a.test.mjs`, check 1. Out of the Tombs out, Flayed One in the graveyard, empty library, draw → "Ann is out — drew from an empty library".
- **Expected:** a creature card returns from the graveyard instead, and you lose only if you can't.
- **Actual:** the second ability isn't implemented at all. The card's own upkeep mill (2, then 4, 6, 8 per turn) makes this likely in long games.
- **Suspect:**
  - `scripts.js:933` (upkeep only).
  - `engine.js:369` sets `emptyDraw`; `engine.js:624` makes the player lose.

### M5 · MAJOR — If a player concedes while the game is waiting on their choice, everyone else is stuck

- **Repro:** `repro/r_concede.test.mjs`.
  1. Lokhust Heavy Destroyer ETB: each player sacrifices a creature.
  2. While Bob is choosing, Bob concedes.
  3. The decision still belongs to Bob, and Continue does nothing.
- **Expected:** a conceded or eliminated player's pending choice is skipped or auto-answered.
- **Actual:** the main button says "Bob is choosing…" indefinitely. The only way out is the stack item's ⋯ → "Do this one by hand", which isn't obvious.
- **Suspect:** `engine.js:648` `playerLoses` filters the stack but never clears `st.decision`. The same happens if a choice is waiting on someone who leaves.

### M6 · MAJOR — Undo removes the last action whoever made it; the "approve walk-back" flow is dead code

- **Repro:** code review. It can't be shown in one-browser hotseat, where every action is yours.
- **Expected:** Undo walks back your own action, or asks the author.
- **Actual:**
  - `doWalkBack` → `store.js:75` `walkBack()` deletes `lastAction()` with no author check.
  - With three browsers, player A pressing Undo (or Ctrl+Z) a moment after player B clicks Continue or casts something removes B's action, not A's.
  - The only feedback is a 10-second banner.
  - `UndoBanner` (`ui_table.js:575`) has Allow/Decline UI for `undo.author`, but nothing ever sets `author`; only `noteUndo` notices are written.

### M7 · MAJOR — Hidden information shown to opponents

1. **Face-down exiled cards (foretold, hideaway, Urianger).** `repro/r09_hidden_info.py`, screenshot `shots/r09_facedown_menu_leak.png`.
   - Joel foretells Ultimate Magic: Meteor. Sam opens Joel's exile and clicks the face-down card.
   - The menu header reads "Ultimate Magic: Meteor".
   - Sam is also offered "Cast it…", "Turn face up" and so on.
   - Suspect: `ui_table.js:428` `openZone` → `openMenu(e, def(c).name, …)`.
2. **Yes/no prompts that name a hidden card are not marked private.** Every other player's panel shows "Waiting for X to choose: <prompt>".
   - Herald's Horn: "reveal Lictor and put it into your hand?" (`repro/r_hidden_prompts.test.mjs`, `scripts.js:823`). Opponents learn the top card even if it isn't revealed.
   - Same pattern, by reading the code: Fight Rigging names the face-down hideaway card (`scripts.js:299`); Explorer's Scope names your top card (`scripts.js:780`).
   - Suspect: `auto.js:326` `may()` never sets `private`; `ui_auto.js` DecisionPanel waiting text.
3. **By design, but worth knowing.** Every client holds the whole game state, including hands, library order and seeds. `window.__bt.getG().state` is one console line away (`main.js:160`).

### M8 · MAJOR — Evolve from Tyranid Prime (its own and the evolve it grants) never adds a counter

- **Repro:** `repro/r_40k_c.test.mjs`. Tyranid Prime (0/4) and Biophagus (1/3) on the battlefield, cast Lictor (3/3) → both "Evolve" triggers resolve, and both have 0 counters.
- **Expected:** a +1/+1 counter on each.
- **Actual:** the evolve trigger is pushed as `ev: 'evolve'`, but only Gyre Sage and Fathom Mage have an `evolve` script. Everything else resolves as a do-nothing reminder.
- **Suspect:**
  - `engine.js:81` grants evolve and `engine.js:283` pushes the trigger.
  - Tyranid Prime has no script.
  - The existing `ty.test.mjs:63` only checks that the keyword is present.

### M9 · MAJOR — Canoptek Wraith can be blocked, and shows no "can't be blocked" icon

- **Repro:**
  - `repro/r_wraith.test.mjs`: `A.blockProblem` returns `null`, and `kwIcons` is empty.
  - UI: `repro/r11_combat_ui.py`, screenshot `shots/r11_sam_blocks.png`. Space Marine Scout is accepted as a blocker for the Wraith.
- **Expected:** blocking is refused, and the icon is shown.
- **Actual:** nothing parses "Wraith Form — This creature can't be blocked." `cards.js` and `engine.js` never produce `unblockable` from printed text. The icon regex in `ui_kw.js:40` requires the line to *start* with "This creature…", and the ability-word prefix breaks it.

### M10 · MAJOR — Cybernetica Datasmith can't be declared as a blocker with automation on

- **Repro:** `repro/r_40k_a.test.mjs` check 2, plus UI `repro/r11_combat_ui.py`. The toast reads "Cybernetica Datasmith can't block — Cybernetica Datasmith can't block it."
- **Expected:** Datasmith blocks normally. Only its Robot tokens can't block.
- **Actual:** the whole-card regex `/can't block/` matches the Robot token's quoted text. There's no override in the block UI.
- **Suspect:** `auto.js:506`.

### M11 · MAJOR — Nurgle's Rot and New Horizons are never attached when cast with automation on

- **Repro:** `repro/r_auras.test.mjs`. Cast either aura → no "enchant what?" prompt, and it sits on the battlefield with `attachedTo: null`.
  - Nurgle's Rot's "when enchanted creature dies" can then never trigger.
- **Expected:** choose what to enchant as you cast it, as Observed Stasis and Eye of Nidhogg already do.
- **Actual:** these two cards are "scripted" (they have trigger scripts), so the cast dialog hides **Choose targets** and shows "Automatic…" instead. But they have no `enters: { targets, aura: true }`.
- **Suspect:**
  - `scripts.js:1042` and `:825`. Compare `:448–452`.
  - `ui_dialogs.js` CastDialog: `A.cardIsScripted` → no targets button.
- **Workaround:** ⋯ → More → "Attach to…".

### M12 · MAJOR — Protection is not implemented, so Vexilus Praetor does nothing

- **Repro:** `repro/r_40k_a.test.mjs` check 3. With Vexilus Praetor out, an opponent's Go for the Throat can target Inquisitor Greyfax, Ann's commander.
- **Expected:** "Commanders you control have protection from everything": they can't be targeted, blocked or damaged, and can't be enchanted or equipped by others.
- **Actual:** there's no protection handling anywhere: targeting (`auto.js:178` `hexproofFor`), blocking (`auto.js:501`), damage, or the icons. The same applies to Reaver Titan (protection from mana value 3 or less) and Datasmith (protection from Robots).

### M13 · MAJOR — Simultaneous triggers don't go on the stack in APNAP order, and can't be reordered

- **Repro:** `repro/r_stack.test.mjs`. Ann (active) has Venomcrawler, Bob has Haruspex, and a creature dies → Bob's trigger ends up *below* Ann's.
- **Expected:**
  - The active player's triggers go on the stack first, so the non-active player's resolve first.
  - Each player chooses the order of their own simultaneous triggers.
- **Actual:**
  - Triggers are pushed in battlefield order (`engine.js:331` `pushTrigger` / `:344` `fireAll` iterate `st.bf`).
  - There's no stack-reorder action; the stack ⋯ menu offers only counter/remove/force-resolve/manual.
  - The brief lists "ordering simultaneous triggers" as a must-have.

### M14 · MAJOR — Signature abilities of several legend/commander options are silently not automated

These are not stubs or reminders. Nothing on screen says the ability is missing.

- **Trazyn the Infinite** (Necron legend option): "has all activated abilities of artifact cards in your graveyard". There's no code and no menu to use those abilities.
- **Magus Lucea Kane** (Tyranid legend option): "{T}: Add {C}{C}. When you next cast an X spell or activate an X ability this turn, copy it". Only the mana is added. `repro/r_40k_c.test.mjs`: one Termagant Swarm, not two.
- **Inquisitor Eisenhorn** (Imperium legend option): "reveal the first card you draw each turn; if instant/sorcery, create Cherubael". There's no prompt and no token. `repro/r_40k_a.test.mjs` check 4.

### Minor

| # | Finding | Repro / evidence | Suspect |
|---|---|---|---|
| m1 | Drach'Nyen's X uses the exiled creature's *current* power (counters and pumps), not the exiled card's printed power. A 1/1 with three counters gives +4, not +1. | `r_40k_b.test.mjs` | `scripts.js:1022` |
| m2 | Assault Suit's "equipped creature can't be sacrificed" isn't enforced: Lokhust's edict offers it. "Can't attack you" is only logged. | `r_40k_b.test.mjs` | `scripts.js:879,988` |
| m3 | The Horus Heresy III asks in seat order (Bob, Ann, Cat), not "starting with you" then turn order (Bob, Cat, Ann). The FF scripts already have an `apnap()` helper. | `r_40k_b.test.mjs` | `scripts.js:1025` |
| m4 | Genestealer Locus: your *own* creatures attacking an opponent don't get +0/+1, though the card says "a creature". | `r_40k_c.test.mjs` | `engine.js:512` (`ac.ctrl !== e.ctrl`) |
| m5 | The War in Heaven's `necrodermis` flag survives death, so the card stays an "artifact card" in the graveyard and wherever it goes next (Imotekh, Psychomancer and so on). | `r_40k_a.test.mjs` | `scripts.js:943`, `engine.js:95`, `:217` |
| m6 | The Golden Throne doesn't save you from drawing from an empty library: the Throne is exiled, then you lose anyway because `emptyDraw` stays set. | `r_40k_a.test.mjs` | `engine.js:624,648` |
| m7 | Callidus Assassin becomes the copy when its ETB *trigger* resolves, not as it enters, so the copied creature's own ETB never fires. Its "destroy" isn't targeted, so it ignores hexproof and ward. | code | `scripts.js:1084` |
| m8 | Loosened targeting: Datasmith's "another target player" can be the same player (the Robot is silently not made); Chaos Mutation's "controlled by different players" isn't enforced (extra targets silently ignored). | code | `scripts.js:1087,1021` |
| m9 | Not automated, and autopay doesn't know about them: Hierophant Bio-Titan's counter-removal discount (`r_40k_c.test.mjs`), Convergence of Dominion's {2} graveyard discount, Abundance, Toxicrene, Nexos, Overgrowth, New Horizons' mana, Chromatic Lantern, Unclaimed Territory. Sceptre of Eternal Glory's "three lands with the same name" condition isn't checked, so autopay can always tap it for three. Biophagus's bonus applies to the next creature whatever mana is spent. Bred for the Hunt draws without asking ("you may"). | code | `engine.js` `spellCost`/`manaSources`; `scripts.js:383` |
| m10 | "Must attack" and attack restrictions aren't enforced or reminded during declare-attackers: Khârn, Knight Rampager (`mustAttack` is set but nothing reads it), Ravener (logged), Seeker of Slaanesh (empty script), Bloodthirster's "can't attack a player it already attacked", Assault Suit's "can't attack you". | code | `ui_table.js` CombatBar |
| m11 | Miracle: nothing happens when a miracle card is drawn. "Miracle" is offered from hand at any time (turns later too), and the dialog warns "Normally sorcery speed". | `r05_cast_ruinous_forces.py` (no prompt on draw) | `ui_dialogs.js:27` |
| m12 | Some UI operations send 2+ actions, so one Undo only half-reverts them: cycling is a move plus a separate draw (Undo leaves the card cycled and only un-draws); the same for delve/convoke taps + cast, and ninjutsu. | `r05_cast_ruinous_forces.py` | `ui_dialogs.js:64–66,165,177–179` |
| m13 | Blocks that break Hexmark Destroyer's six-blocker rule are accepted in the UI, then silently removed after Block, and the defender can't redo them. With automation off, menace is the same (no warning). | `r11_combat_ui.py`, engine | `engine.js` `declareBlockers` |
| m14 | Gets sluggish late in long games. With 61 turns, 1,300 actions and 54 permanents: any UI-store change (hover preview, toast) takes about 150 ms to paint; an ordinary action about 400 ms send-to-paint; Undo (full replay) about 0.8 s. Full replay is 0.3 s, so the time is mostly re-rendering the whole `GameView` on every `ui` change. | `r14_perf.py`, `r14b_perf_detail.py` | `ui_table.js` `GameView` uses `useStore(ui)` |
| m15 | Game log: only the last 300 lines are rendered, with no way to see earlier ones. It includes "quiet" lines (mana taps, tap/untap). It jumps to the bottom on every new line, even while you're scrolled up reading. | code | `ui_table.js:558` |
| m16 | Rewind covers only the current turn. Going further means Undoing the turn-start action first, then rewinding again. | `r07_undo_rewind.py` | `ui_dialogs.js:355` |
| m17 | Records group players by display name, so a name change splits a player's stats. | code | `main.js` `Records` |
| m18 | Sign-in treats any error reading the allowlist (e.g. offline, transient) as "isn't on the guest list". | code | `net.js:33–34` |
| m19 | Judge: if the asker closes the tab mid-request, the entry shows "Claude is thinking…" forever for everyone. The system prompt says the table plays "the four Final Fantasy Commander precon decks", but there are now eight. | code | `ui_judge.js:9,44–60` |
| m20 | "Shuffle up & deal" isn't disabled after the first click. Over Firebase latency a double-click could push two `setup` actions, re-dealing and leaving orphan cards in `st.cards`. **Not reproduced:** local mode unmounts too fast. | code | `main.js:92`, `engine.js` `setup` |
| m21 | At 1280×800 the docked stack panel covers the third player's board while choosing targets (Sol Ring was hidden under it), so "click on the table" doesn't work for those cards. The panel can be collapsed. | `shots/r13_targets_last_step.png` | layout |
| m22 | Hand menu for foretell cards reads "Foretell {5}{R}" (the cast-from-foretell cost), but clicking it pays {2} to foretell. | `r09_hidden_info.py` | `ui_table.js` `handMenu` |

### Cosmetic

| # | Finding | Evidence |
|---|---|---|
| c1 | Phase bar labels overlap at 1280 and 1440 widths: "Main 1" sits over "Begin combat", "End combat" and "Main 2" over "End step", "Untap" and "Cleanup" are clipped. At 1920 it's fine. | `shots/r02_board_1280_seat0.png`, `r02_board_1440_seat1.png`; `style.css:110–120,353–355` |
| c2 | A creature's own conditional keywords are drawn as gold "borrowed" icons, and the legend says "· granted": Cid (flying on your turn), Kefka (indestructible on your turn), Deathleaper (double strike the turn it entered). | `repro/r_icons.mjs` |
| c3 | Distribute panel: steppers are misaligned when a card name wraps. | `shots/r13_distribute.png` |
| c4 | Block-refusal toast repeats itself ("X can't block — X can't block it"), and toasts are drawn as huge text across the board. | `shots/r11_sam_blocks.png` |
| c5 | "Choose one or more" cards (Kill! Maim! Burn!) prompt "Choose a mode". | `r13_decisions_ui.py` |

---

## Checked and working

- **Setup:**
  - Lobby and seating.
  - Deck picker grouped "Final Fantasy" / "Warhammer 40K", 8 decks.
  - Commander picker with legend options.
  - Automation checkbox on by default.
  - All 8 decks have 100 cards with every card defined.
- **Mulligans:**
  - First mulligan free in 3-player.
  - The second needs one card on the bottom; Keep stays disabled until it's chosen, and the chosen card goes to the bottom.
  - Repeated mulligans work, and Undo walks them back.
- **Turn structure:**
  - Nothing advanced on its own over 3 s.
  - Next, Skip to end step and phase-bar jumps all draw and trigger correctly.
  - Hold-on confirm, Continue/pass flow, and the caster auto-passing.
  - Small triggers resolve on their own in quick mode; "may", target and mode triggers wait.
- **Casting:**
  - Auto-pay; X costs (Their Number Is Legion, Broodlord, Termagant Swarm).
  - Squad ×2 (3 Honour Guards, 4/4 each); convoke helper chips; delve and improvise options present.
  - Kicker (Rite of Replication ×5); overload (Vandalblast).
  - Adventure half (Swift End) — only the creature half is broken (B1).
  - Flashback: Dread Return with its sacrifice cost; Past in Flames giving flashback; Past in Flames' own flashback → exile.
  - Foretell then cast from exile (Meteor's from-exile clause works); blitz, including Sabin from the graveyard.
  - Cascade, with the right card picked and the rest on the bottom; casting from graveyard and exile.
  - Commander tax (+2 shown, total 6); the "Pay & cast anyway" path exists.
  - The cascade crash seen once (`r06`) came from my own direct state edit. Through real actions cascade works (`r06_cascade_crash.py`).
- **Decisions:**
  - Mode → multi-step targets with Back/Next; illegal choices can't be clicked.
  - Distribute panel; card pickers with "only you see these"; yes/no with cards shown.
  - The defending player decides where the card says so (Tomb Blade, Neyam).
- **Combat** (`r_combat.test.mjs`, 10/10):
  - Trample + deathtouch; double strike + trample after the blocker dies.
  - A first-strike blocker kills before damage; lifelink blocker; deathtouch vs indestructible.
  - 21 commander damage; menace single block removed; Bloodthirster's untap + second combat; Hexmark with 6 blockers.
  - Flying refusal and menace "Block with" disabled in the UI.
- **Control changes** (`r_control.test.mjs`, 7/7):
  - Assault Suit gives control and untaps, then it comes back.
  - Khârn's prevention + control change + draw 2.
  - Horus Heresy steals and the creatures return when the Saga leaves.
- **Ability icons:**
  - Every creature in all 8 decks shows its printed keywords; only the Wraith (M9) and the self-conditional ones (c2) are off (`r_icons.mjs`).
  - Gold borrowed icons show their source in the hover legend ("from Old One Eye", "from Lightning Greaves").
  - Tapped and small cards cap at 3 icons and fold the rest into "+N".
  - The Icon key panel lists all 16 entries and fits at 1280×800.
- **Undo/rewind** (`r07_undo_rewind.py`):
  - Undoing every action of an automated spell restores the state byte-for-byte; the same after passing a turn.
  - Rewind dialog lists this turn's actions; "Rewind the whole turn" works; the banner tells everyone.
- **Judge, reports, records:**
  - Judge with no key answers "No API key yet…".
  - Bug report needs a note and stores note, actions and board.
  - Call the game → game-over box → record written → Walk back removes the record and reopens the game.
  - Life 0 → "last player standing" → record; Records page totals; admin page lists reports.
- **Menus:** creature, equipment, game menu (incl. Play as…, concede, restart, cancel), graveyard and exile menus, library menu.
- **Engine robustness:**
  - All 11 existing suites pass (585 checks).
  - `v1eq.mjs 20`: all identical.
  - Existing soaks: `DECKS=all QUICK=1 soak.mjs 30` and `DECKS=40k soak.mjs 30`, 0 problems.
  - My long soak (`r_longsoak.mjs`): 24 three-player games across all 8 decks, played until someone won (15–44 turns, up to 970 actions each). 0 exceptions, 0 script errors, 0 stuck states, replay identical every time; apply about 1 ms per action.
- **Automation sample read against Oracle text (about 150 cards):**
  - About 30 each for Imperium, Necron, Ruinous and Tyranid.
  - About 10–12 each for the four FF decks.
  - The FF scripts I read matched their text: Tidus, Yojimbo, Fight Rigging, Valefor, Sin, Wakka, Cloud, Tifa, Sephiroth, Meteor, Yuffie, Zack, Strago & Relm, Kefka, Gogo, Terra, Celes, Locke, Umaro, Y'shtola, G'raha, Urianger, Emet-Selch, Sublime Epiphany. The FF problems I found are B1 (adventure creatures) and the "granted" icons in c2.

## Not covered

- **Real multiplayer over Firebase.** Two- or three-browser sync, races, reconnects and presence need signing in, which was out of scope. M6, m18 and m20 come from reading `net.js`, `store.js` and `main.js`.
  - Also from reading that code: actions queued while a client is offline keep their old push keys. On reconnect they would be inserted earlier in everyone's history and replayed in that order. Not testable here.
- **Database rules.** They aren't in the repo, so who can read the allowlist, the judge key and other players' data couldn't be checked. Admin detection relies on the rules (`net.js:33`).
- **Live site.** `https://mtg.joelkoopman.com` was blocked from this sandbox (TLS connection reset by the proxy). I did confirm the committed `dist/app.js` contains the latest Forces scripts.
- **A real Judge answer** (no API key), and the bug-report screenshot (html2canvas loads from a CDN; I saved a report with the screenshot turned off).
- **The repo's own browser tests** `test/t1–t13.py` and the playtest `s*/w*` scripts were not re-run. My `r01–r15` scripts cover the same flows.
- **Not exercised:** phasing (Clever Concealment), sagas beyond Horus Heresy, War in Heaven and Yojimbo, token copies beyond Squad and Rite, and monarch.
- **FF decks were sampled more lightly** than the Warhammer decks: about 10–12 cards each, not 25. The FF code has the most existing test coverage, and the bugs I found were concentrated in the Warhammer scripts.
