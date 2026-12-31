import { ActiveSkillModel } from '../../jobs/_character-base.abstract';
import { genSkillList } from '../../utils/gen-skill-list';

/**
 * Suffragium (PR_SUFFRAGIUM 67) — the client's own table is the whole skill: "Reduz a
 * Conjuração Variável de todos do grupo ao redor do usuário por 60 segundos", max level 3,
 * "Nível l Conjuração variável" -10% / -15% / -20%. bROWiki repeats those three numbers and
 * rAthena's renewal `status_change_start` computes the same ladder (`val2 = 5 + val1 * 5`).
 * https://browiki.org/wiki/Suffragium
 *
 * It is Conjuração Variável and nothing else — not the fixed cast, not the after-cast delay —
 * so it carries `vctBySkill` alone, the key the panel labels "Conj. Variável (hab.)".
 *
 * That key is also what settles how it stacks with Poema de Bragi, which is the question the
 * report came with. `calcSkillAspd` sums every `vctBySkill` source and applies the sum as one
 * stage, multiplied against the equipment `vct` stage rather than added to it — exactly what
 * bROWiki states for this skill: "A redução da conjuração variável é somada à Poema de Bragi
 * (-20% + -20% = -40%), mas esse valor não se soma aos bônus de equipamentos." So Suffragium 3
 * with Bragi is -40% off the variable cast, and gear reductions still multiply on top.
 *
 * (rAthena routes the two through different variable-cast stages — Suffragium through
 * `varcast_r`, Bragi through `reduce_cast_rate` alongside the item `varcastrate` — which is
 * the opposite grouping. bROWiki describes bRO, and the repo's Bragi row already follows it,
 * so the two rows stay consistent with each other and with the wiki.)
 *
 * Party-wide, and the Sacerdote line casts it: the same factory therefore feeds both the
 * shared `JobBuffs` row every other class receives and that line's own active list, with
 * `supersededBuffNames` keeping a Priest from being offered the row twice.
 */
export const SuffragiumFn = (): ActiveSkillModel => ({
  name: 'Suffragium',
  label: 'Suffragium',
  icon: 67,
  inputType: 'dropdown',
  dropdown: genSkillList(3, (level) => ({ vctBySkill: 5 + level * 5 })),
});
