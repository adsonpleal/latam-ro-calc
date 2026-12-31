import { Store } from '../state/store';
import { PreviewPreferences } from './preview-preferences';
import { PickerRequest, PickerResult } from '../../app/layout/pages/ro-calculator/item-picker/item-picker.model';
import { SlotColorPickerEvent, SlotColorPickerRequest } from '../../app/layout/pages/ro-calculator/slot-color-picker/slot-color-picker.model';

/** Only one request can own a picker; replacement settles the previous promise. */
export class PickerRequests<Request, Result> extends Store<Request | null> {
  private finish?: (result: Result) => void;
  constructor(private readonly dismissed: Result) { super(null); }
  open(request: Request): Promise<Result> {
    this.close();
    return new Promise(resolve => { this.finish = resolve; this.set(request); });
  }
  settle(result: Result): void {
    const finish = this.finish; this.finish = undefined; this.set(null); finish?.(result);
  }
  close(): void { this.settle(this.dismissed); }
}
export class ItemPicker extends PickerRequests<PickerRequest, PickerResult> {
  /**
   * Set while the calculator is in RO Stars mode: what the store asks for a row. It also
   * takes "Criar item" out of the lists, since nothing outside the store can be worn there.
   */
  rosPriceOf: ((value: string | number) => number | undefined) | null = null;
  constructor(private readonly previews?: PreviewPreferences) { super({ committed: false }); }
  override open(request: PickerRequest): Promise<PickerResult> {
    const priceOf = this.rosPriceOf;
    if (priceOf && request.mode === 'flat') {
      request = { ...request, createKind: undefined };
      if (request.iconKey) request.options = request.options.map(option => ({ ...option, price: priceOf(option.value as string | number) }));
    }
    if (this.previews?.getSnapshot() === false && request.mode === 'flat') {
      const items = request.items;
      request = { ...request, options: request.options.filter(option =>
        !option['preRelease'] && !items?.[Number(option.value)]?.preRelease) };
    }
    return super.open(request);
  }
}
export class ColorPicker extends PickerRequests<SlotColorPickerRequest, SlotColorPickerEvent> {
  constructor() { super({ kind: 'dismiss' }); }
}
