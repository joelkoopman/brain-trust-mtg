// Planechase with "Automate cards" off: static plane effects apply inconsistently.
import { E, A, cards as CARDS, put, check, report, AN, BOB, pcGame, setPlane, P, kw } from './common.mjs';
const g = pcGame(['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], false); const c = put(g, BOB, 'Biophagus');
setPlane(g, 'Krosa'); const krosa = P(g, c)[0];
setPlane(g, 'Sokenzan'); const sok = [P(g, c)[0], kw(g, c).has('haste')];
setPlane(g, 'Gavony'); const gav = kw(g, c).has('vigilance');
check('auto off: Krosa +2/+2 and Sokenzan +1/+1 applied, but Sokenzan haste / Gavony vigilance are not — the same kind of static treated two ways', !(krosa === 3 && sok[0] === 2 && !sok[1] && !gav), { krosaPower: krosa, sokenzan: sok, gavonyVigilance: gav });
process.exit(report() ? 1 : 0);
