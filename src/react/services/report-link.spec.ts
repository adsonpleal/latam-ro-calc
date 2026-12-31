import { describe, expect, it, vi } from 'vitest';
import { attachBuildToReportLinks } from './report-link';

const REPORT = 'https://issues.latam-tools.com.br/novo?projeto=simulador';
const BUILD = 'https://simulador.latam-tools.com.br/s/N4Ig.A-b$9/';

/** The three things the listener touches, without a DOM: the suite runs on node. */
function page(href: string) {
  const link = { href };
  const handlers = new Map<string, (e: Event) => void>();
  const target = {
    addEventListener: (type: string, fn: unknown) => void handlers.set(type, fn as (e: Event) => void),
    removeEventListener: (type: string) => void handlers.delete(type),
  } as unknown as Document;
  const click = (type = 'click') => handlers.get(type)?.({ target: { closest: () => link } } as unknown as Event);
  return { link, target, click, handlers };
}

describe('attachBuildToReportLinks', () => {
  it('adds the build that is open at the moment of each click', () => {
    const { link, target, click } = page(REPORT);
    let build = BUILD;
    attachBuildToReportLinks(target, REPORT, () => build);
    click();
    expect(link.href).toBe(`${REPORT}#build=${encodeURIComponent(BUILD)}`);
    build = BUILD.replace('N4Ig', 'Outra');
    click('auxclick');
    expect(link.href).toBe(`${REPORT}#build=${encodeURIComponent(build)}`);
  });

  it('leaves every other link alone', () => {
    const board = 'https://issues.latam-tools.com.br/?projeto=simulador';
    const { link, target, click } = page(board);
    attachBuildToReportLinks(target, REPORT, () => BUILD);
    click();
    expect(link.href).toBe(board);
  });

  it('still opens the form when there is no build, or it cannot be encoded', () => {
    const { link, target, click } = page(REPORT);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const detach = attachBuildToReportLinks(target, REPORT, () => null);
    click();
    expect(link.href).toBe(REPORT);
    detach();
    attachBuildToReportLinks(target, REPORT, () => {
      throw new Error('boom');
    });
    click();
    expect(link.href).toBe(REPORT);
  });

  it('can be detached', () => {
    const { target, handlers } = page(REPORT);
    attachBuildToReportLinks(target, REPORT, () => BUILD)();
    expect(handlers.size).toBe(0);
  });
});
