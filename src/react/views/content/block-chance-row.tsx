import { displayPipe, interpolate, Render } from '../render';
import { useText } from '../../state/use-text';

/** The step between the two outcomes of a hit and its mean: the share the player target
 *  blocks outright. Absent against monsters, which block nothing. */
export function BlockChanceRow({ chance, services }: { chance: number | undefined; services: any }) {
  const t = useText();
  if (!chance) return null;

  return <Render tag="div" props={{ className: 'kv' }}><Render tag="span" props={{}}>{t('pop.targetBlock')}</Render>
    <Render tag="span" props={{}}>{interpolate(['× ', '%'], [displayPipe('number', 100 - chance, ['1.0-1'], services)])}</Render></Render>;
}
