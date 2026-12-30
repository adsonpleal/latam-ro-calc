import { ReactNode, useMemo, useState } from 'react';
import type { ItemModel } from '../../app/models/item.model';
import { ROS_BUDGET, rosRefineCap } from '../../app/ros/ros-rules';
import { ROS_SHOP_KEYS } from '../../app/ros/ros-data';
import { isRosCartItem, RosCart, RosCartLine, rosCartKey, rosQuantityToStore } from '../../app/ros/ros-cart';
import { ROS_TOTAL_POINTS } from '../../app/ros/ros-skill-tree';
import { formatNumber } from '../../app/utils/format-number';
import type { ApplicationServices } from '../services/application';
import { iconUrl, missingIcon } from '../services/assets';
import type { CalculatorSession } from '../state/calculator-session';
import { useText } from '../state/use-text';
import { Dialog } from '../ui/dialog';
import { Button, Icon } from '../ui/primitives';
import { Select } from '../ui/select';
import { useTooltip } from '../ui/tooltip';

/**
 * RO Stars' own controls around the calculator: the bill that stays on screen while the
 * build changes, the cart behind it, and the doors to the skill tree. Loaded on demand, only
 * in ROS mode; the styles are in `ros.css`, which `calculator-styles.ts` loads with the rest.
 */

const zeny = (value: number) => formatNumber(value, 0, 0);
const spentPoints = (vm: CalculatorSession) => Object.values(vm.model.rosSkillTree ?? {}).reduce((sum, level) => sum + level, 0);

export function RosDock({ vm, services }: { vm: CalculatorSession; services: ApplicationServices }) {
  const t = useText();
  const { cart } = vm.ros;
  return <>
    <section className="ros-dock" aria-label={t('ros.cartTitle')}>
      <button type="button" className="ros-dock__cart" aria-haspopup="dialog" aria-expanded={vm.rosCartOpen}
        onClick={() => vm.action(() => { vm.rosCartOpen = true; })}>
        <Icon name="shopping-cart" aria-hidden="true" />
        <span className="ros-dock__label">{t('ros.cart')}</span>
        <strong className="ros-dock__total">{t('ros.price', { price: zeny(cart.total) })}</strong>
        <MoneyLeft cart={cart} />
      </button>
      <button type="button" className="ros-dock__tree" aria-haspopup="dialog" aria-expanded={vm.rosTreeOpen}
        aria-label={`${t('ros.tree')}, ${t('ros.treeSpent', { spent: spentPoints(vm), total: ROS_TOTAL_POINTS })}`}
        onClick={() => vm.action(() => vm.openRosTree())}>
        <Icon name="table" aria-hidden="true" />
        <span className="ros-dock__label">{t('ros.tree')}</span>
        <span className="ros-dock__points">{spentPoints(vm)}/{ROS_TOTAL_POINTS}</span>
      </button>
    </section>
    {vm.rosCartOpen && <RosCartDialog vm={vm} services={services} cart={cart} />}
  </>;
}

function MoneyLeft({ cart }: { cart: RosCart }) {
  const t = useText();
  const over = cart.left < 0;
  return <span className={`ros-money ${over ? 'ros-money--over' : ''}`}>
    {over && <Icon name="exclamation-triangle" aria-hidden="true" />}
    {t(over ? 'ros.over' : 'ros.left', { price: zeny(Math.abs(cart.left)) })}
  </span>;
}

function RosCartDialog({ vm, services, cart }: { vm: CalculatorSession; services: ApplicationServices; cart: RosCart }) {
  const t = useText();
  const nameOf = (id: number) => {
    const slots = vm.items[id]?.slots;
    return `${vm.ros.context.catalog.nameOf(id, vm.items, services.locale.locale)}${slots ? ` [${slots}]` : ''}`;
  };
  const setQuantity = (line: RosCartLine, quantity: number) =>
    vm.action(() => vm.onRosCartChange(line.key, rosQuantityToStore(line, quantity)));
  const add = (id: number, refine: number) => {
    const key = rosCartKey(id, refine);
    const line = cart.shops.flatMap((shop) => shop.lines).find((entry) => entry.key === key);
    if (line) setQuantity(line, line.quantity + 1);
    else vm.action(() => vm.onRosCartChange(key, 1));
  };
  const used = Math.min(100, (cart.total / ROS_BUDGET) * 100);

  return <Dialog visible modal dismissableMask header={t('ros.cartTitle')} className="ros-cart"
    style={{ width: '680px', maxWidth: '96vw' }} onVisibleChange={(visible) => vm.action(() => { vm.rosCartOpen = visible; })}
    footer={<div className="ros-cart__sum" role="status">
      <div className={`ros-cart__meter ${cart.left < 0 ? 'ros-cart__meter--over' : ''}`} aria-hidden="true"><span style={{ width: `${used}%` }} /></div>
      <span>{t('ros.total')} <strong>{t('ros.price', { price: zeny(cart.total) })}</strong></span>
      <MoneyLeft cart={cart} />
      <small>{t('ros.budget', { price: zeny(cart.budget) })}</small>
    </div>}>
    <p className="ros-cart__note">{t('ros.cartNote')}</p>
    <AddItem vm={vm} nameOf={nameOf} onAdd={add} />
    {!cart.shops.length && <p className="ros-cart__empty">{t('ros.cartEmpty')}</p>}
    {cart.shops.map(({ shop, lines, subtotal }) => <CartGroup key={shop} title={t(ROS_SHOP_KEYS[shop])} subtotal={subtotal}>
      {lines.map((line) => <CartLine key={line.key} line={line} name={nameOf(line.id)} onQuantity={(quantity) => setQuantity(line, quantity)}
        description={vm.itemDescTooltip(line.id)} />)}
    </CartGroup>)}
    {cart.ores.length > 0 && <CartGroup title={t('ros.ores')} subtotal={cart.ores.reduce((sum, ore) => sum + ore.subtotal, 0)}>
      {cart.ores.map((ore) => <li key={ore.id} className="ros-line">
        <ItemIcon id={ore.id} />
        <span className="ros-line__name">{ore.quantity}× {nameOf(ore.id)}<small>{t('ros.each', { price: zeny(ore.unit) })}</small></span>
        <span className="ros-line__subtotal">{t('ros.price', { price: zeny(ore.subtotal) })}</span>
      </li>)}
    </CartGroup>}
  </Dialog>;
}

const ItemIcon = ({ id }: { id: number }) => <img className="ros-line__icon" src={iconUrl(id, 'item')} alt="" {...missingIcon} />;

function CartGroup({ title, subtotal, children }: { title: string; subtotal: number; children: ReactNode }) {
  const t = useText();
  return <section className="ros-cart__group">
    <h3 className="calc-section-heading"><span>{title}</span><span>{t('ros.price', { price: zeny(subtotal) })}</span></h3>
    <ul>{children}</ul>
  </section>;
}

function CartLine({ line, name, description, onQuantity }: {
  line: RosCartLine; name: string; description: string; onQuantity: (quantity: number) => void;
}) {
  const t = useText();
  const tip = useTooltip({ text: description, position: 'top', className: 'item_desc_tooltip', showDelay: 400, escape: false });
  const label = line.refine > 0 ? `+${line.refine} ${name}` : name;
  return <li className="ros-line">
    <ItemIcon id={line.id} />
    <span className="ros-line__name"><span {...tip.triggerProps} tabIndex={0}>{label}</span>
      <small>{t('ros.each', { price: zeny(line.unit) })}
        {line.limit !== undefined && <> · {t('ros.limit', { count: line.limit })}</>}
        {line.fromBuild > 0 && <> · {t('ros.inBuild')}</>}
      </small>
    </span>
    {tip.tooltip}
    <span className="ros-steps">
      <Button icon="minus" className="ui-button-text" aria-label={t('ros.removeOne', { name: label })}
        disabled={line.quantity <= line.fromBuild} onClick={() => onQuantity(line.quantity - 1)} />
      <QuantityField key={line.quantity} label={t('ros.quantity', { name: label })} value={line.quantity} onCommit={onQuantity} />
      <Button icon="plus" className="ui-button-text" aria-label={t('ros.addOne', { name: label })}
        disabled={line.limit !== undefined && line.quantity >= line.limit} onClick={() => onQuantity(line.quantity + 1)} />
    </span>
    <span className="ros-line__subtotal">{t('ros.price', { price: zeny(line.subtotal) })}</span>
  </li>;
}

/** Written on leaving the field, not on every key: "12" passes through "1", and an empty field through nothing. */
function QuantityField({ value, label, onCommit }: { value: number; label: string; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    const next = Number(draft);
    if (draft.trim() && next !== value) onCommit(next);
    // A quantity the rules refused leaves `value` as it was, so the draft goes back to it.
    setDraft(String(value));
  };
  return <input className="ui-inputtext ros-steps__field" type="number" inputMode="numeric" min={0} value={draft} aria-label={label}
    onChange={(event) => setDraft(event.target.value)} onBlur={commit}
    onKeyDown={(event) => { if (event.key === 'Enter') commit(); }} />;
}

interface StoreOption { value: number; label: string; price: number; }

function AddItem({ vm, nameOf, onAdd }: { vm: CalculatorSession; nameOf: (id: number) => string; onAdd: (id: number, refine: number) => void }) {
  const t = useText();
  const [picked, setPicked] = useState<number | null>(null);
  const [refine, setRefine] = useState(0);
  const { catalog } = vm.ros.context;
  const options = useMemo((): StoreOption[] => catalog.store
    .filter(({ id }) => isRosCartItem(catalog, id, vm.model.class))
    .map(({ id, price }) => ({ value: id, label: nameOf(id), price }))
    .sort((a, b) => a.label.localeCompare(b.label)), [catalog, vm.items, vm.model.class]);
  const cap = picked ? rosRefineCap(vm.items[picked] as ItemModel) : 0;
  const refines = useMemo(() => Array.from({ length: cap + 1 }, (_, value) => ({ value, label: `+${value}` })), [cap]);
  // The item that was just added stays picked: pressing the button again adds another.
  return <div className="ros-cart__add">
    <Select inputId="ros-add-item" ariaLabel={t('ros.addItem')} placeholder={t('ros.addItem')} options={options} value={picked}
      autoDisplayFirst={false} filter showClear resetFilterOnHide virtualScroll virtualScrollItemSize={38} scrollHeight="300px"
      onChange={(value) => { setPicked(value); setRefine(0); }}
      renderItem={(option: StoreOption) => <span className="ros-option">
        <img src={iconUrl(option.value, 'item')} alt="" {...missingIcon} /><span>{option.label}</span>
        <span className="ros-price">{t('ros.price', { price: zeny(option.price) })}</span></span>} />
    {cap > 0 && <Select inputId="ros-add-refine" className="ros-cart__refine" ariaLabel={t('ros.refine')} options={refines} value={refine} onChange={setRefine} />}
    <Button icon="plus" label={t('ros.add')} disabled={!picked} onClick={() => onAdd(picked, refine)} />
  </div>;
}

/** Heads the Habilidades tab: says where the skill levels come from, and opens the tree. */
export function RosSkillPrompt({ vm }: { vm: CalculatorSession }) {
  const t = useText();
  const spent = spentPoints(vm);
  return <div className="ros-prompt">
    <p>{spent ? t('ros.treeSummary', { spent, total: ROS_TOTAL_POINTS }) : t('ros.treeEmptyPrompt')}</p>
    <Button icon="table" label={t(spent ? 'ros.treeEdit' : 'ros.treeBuild')} className="ui-button-outlined ui-button-sm"
      onClick={() => vm.action(() => vm.openRosTree())} />
  </div>;
}
