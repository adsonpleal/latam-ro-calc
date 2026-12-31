import { ReactNode, useMemo, useState } from 'react';
import { ROS_BUDGET } from '../../app/ros/ros-rules';
import { ROS_SHOP_KEYS } from '../../app/ros/ros-data';
import { isRosCartItem, RosCart, RosCartLine } from '../../app/ros/ros-cart';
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
  // The build pays for the one it uses, so a cart asking for no more than that holds nothing.
  const setQuantity = (line: RosCartLine, quantity: number) =>
    vm.action(() => vm.onRosCartChange(line.id, quantity <= line.fromBuild ? 0 : quantity));
  const lines = [...cart.shops.flatMap((shop) => shop.lines), ...cart.ores];
  const row = (line: RosCartLine) => <CartLine key={line.id} line={line} name={nameOf(line.id)} description={vm.itemDescTooltip(line.id)}
    onQuantity={(quantity) => setQuantity(line, quantity)} />;
  const used = Math.min(100, (cart.total / ROS_BUDGET) * 100);

  return <Dialog visible modal dismissableMask header={t('ros.cartTitle')} className="ros-cart"
    style={{ width: '680px', maxWidth: '96vw' }} onVisibleChange={(visible) => vm.action(() => { vm.rosCartOpen = visible; })}
    footer={<div className="ros-cart__sum" role="status">
      <div className={`ros-cart__meter ${cart.left < 0 ? 'ros-cart__meter--over' : ''}`} aria-hidden="true"><span style={{ width: `${used}%` }} /></div>
      <span>{t('ros.total')} <strong>{t('ros.price', { price: zeny(cart.total) })}</strong></span>
      <MoneyLeft cart={cart} />
      <small>{t('ros.budget', { price: zeny(cart.budget) })}</small>
    </div>}>
    <AddItems vm={vm} nameOf={nameOf} lines={lines} />
    <div className="ros-cart__list">
      {!lines.length && <p className="ros-cart__empty">{t('ros.cartEmpty')}</p>}
      {cart.shops.map((shop) => <CartGroup key={shop.shop} title={t(ROS_SHOP_KEYS[shop.shop])} subtotal={shop.subtotal}>{shop.lines.map(row)}</CartGroup>)}
      {cart.ores.length > 0 && <CartGroup title={t('ros.ores')} subtotal={cart.ores.reduce((sum, ore) => sum + ore.subtotal, 0)}>{cart.ores.map(row)}</CartGroup>}
    </div>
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
  // The description stays out of the row: inside it, a tap on its close button would open it again.
  return <>
    <li className="ros-line" {...tip.triggerProps} tabIndex={0}>
      <ItemIcon id={line.id} />
      <span className="ros-line__name">{!line.adjustable && line.quantity > 1 ? `${line.quantity}× ` : ''}{name}
        <small>{t('ros.each', { price: zeny(line.unit) })}
          {line.limit !== undefined && <> · {t('ros.limit', { count: line.limit })}</>}
          {line.adjustable && line.fromBuild > 0 && <> · {t('ros.inBuild')}</>}
        </small>
      </span>
      {/* Tapping or focusing the quantity changes it, and does not open the description too. */}
      {line.adjustable && <span className="ros-steps" onClick={(event) => event.stopPropagation()} onFocus={(event) => event.stopPropagation()}>
        <Button icon="minus" className="ui-button-sm" aria-label={t('ros.removeOne', { name })}
          disabled={line.quantity <= line.fromBuild} onClick={() => onQuantity(line.quantity - 1)} />
        <QuantityField key={line.quantity} label={t('ros.quantity', { name })} value={line.quantity} onCommit={onQuantity} />
        <Button icon="plus" className="ui-button-sm" aria-label={t('ros.addOne', { name })}
          disabled={line.limit !== undefined && line.quantity >= line.limit} onClick={() => onQuantity(line.quantity + 1)} />
      </span>}
      <span className="ros-line__subtotal">{t('ros.price', { price: zeny(line.subtotal) })}</span>
    </li>
    {tip.tooltip}
  </>;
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

interface StoreOption { value: number; label: string; price: number; disabled: boolean; }

/**
 * Everything the store sells besides gear and cards, ticked when it is on the bill. Built for
 * the keyboard: type, pick with the arrows and Enter or Space, and type the next one.
 */
function AddItems({ vm, nameOf, lines }: { vm: CalculatorSession; nameOf: (id: number) => string; lines: RosCartLine[] }) {
  const t = useText();
  const { catalog } = vm.ros.context;
  const onSale = useMemo(() => catalog.store
    .filter(({ id }) => isRosCartItem(catalog, id, vm.model.class))
    .map(({ id, price }) => ({ value: id, label: nameOf(id), price }))
    .sort((a, b) => a.label.localeCompare(b.label)), [catalog, vm.items, vm.model.class]);
  const bought = lines.filter((line) => line.adjustable);
  const value = bought.map(({ id }) => id);
  // What the build itself uses is taken out in the build.
  const inUse = new Set(bought.filter(({ fromBuild }) => fromBuild > 0).map(({ id }) => id));
  const options = useMemo((): StoreOption[] => onSale.map((option) => ({ ...option, disabled: inUse.has(option.value) })), [onSale, [...inUse].join()]);
  const change = (next: number[]) => vm.action(() => {
    for (const id of next) if (!value.includes(id)) vm.onRosCartChange(id, 1);
    for (const id of value) if (!next.includes(id)) vm.onRosCartChange(id, 0);
  });
  return <div className="ros-cart__add">
    <Select kind="multiselect" inputId="ros-add-item" placeholder={t('ros.addItem')} hideSelected showToggleAll={false}
      options={options} value={value} optionValue="value" filter filterPlaceholder={t('ros.searchItem')} resetFilterOnHide
      virtualScroll virtualScrollItemSize={38} scrollHeight="300px" onChange={change}
      renderItem={(option: StoreOption) => <span className="ros-option">
        <img src={iconUrl(option.value, 'item')} alt="" {...missingIcon} /><span>{option.label}</span>
        <span className="ros-price">{t('ros.price', { price: zeny(option.price) })}</span></span>} />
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
