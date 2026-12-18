// Review repro: 40K auras (Nurgle's Rot, New Horizons) are scripted only for their triggers, so with automation on nothing asks
// what they enchant (unlike Observed Stasis / Eye of Nidhogg, which have an `enters` aura target). The cast dialog also hides
// "Choose targets" for scripted cards, so the aura resolves attached to nothing.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, zone } from './common.mjs';
for (const [deck, name, other] of [['The Ruinous Powers', "Nurgle's Rot", 'Lictor'], ['Tyranid Swarm', 'New Horizons', null]]) {
  const g = game([deck, 'Tyranid Swarm', 'Limit Break']);
  if (other) put(g, BOB, other); put(g, AN, deck === 'Tyranid Swarm' ? 'Forest' : 'Swamp'); put(g, AN, deck === 'Tyranid Swarm' ? 'Lictor' : 'Seeker of Slaanesh');
  const a = toHand(g, AN, name); g.act({ t: 'cast', p: AN, iid: a });
  const asked = []; resolveAll(g, [d => { asked.push(d.spec.prompt || d.spec.groups?.map(x => x.prompt).join('/')); return undefined; }]);
  check(`${name}: asked what to enchant and attached on resolution`, !!g.st.cards[a].attachedTo, { zone: zone(g, a), attachedTo: g.st.cards[a].attachedTo, prompts: asked });
}
process.exit(report() ? 1 : 0);
