import { afterEach, describe, expect, it } from 'vitest';
import { captureShareEntry, isLinkInFragment, resetShareEntry, shareEntryHref } from './share-entry';
import { readShareToken } from './share-path';

afterEach(() => resetShareEntry());

describe('isLinkInFragment', () => {
  it('is a link the browser would not load by itself', () => {
    expect(isLinkInFragment('https://x/#/?b=abc')).toBe(true);
    expect(isLinkInFragment('https://x/#/?customItem=abc')).toBe(true);
    // These load the page, or are the page as the app leaves it.
    for (const href of ['https://x/s/abc/', 'https://x/?b=abc', 'https://x/?b=abc#/', 'https://x/#/', 'https://x/']) expect(isLinkInFragment(href), href).toBe(false);
  });
});

describe('shareEntryHref', () => {
  it('returns what was captured, not what the URL later became', () => {
    // The whole point: by the time the app reads it, `window.location.href` is
    // '<origin>/#/' — the router's first replaceState resolved '#/' against
    // <base href="/"> and took the share path with it.
    captureShareEntry('https://simulador.latam-tools.com.br/s/abc/');
    expect(readShareToken(shareEntryHref())).toBe('abc');
  });

  it('falls back to the live URL when nothing was captured', () => {
    // No DOM in this suite, so the fallback is the empty string rather than a throw.
    expect(shareEntryHref()).toBe('');
  });

  it('keeps the last capture', () => {
    captureShareEntry('https://x/s/one/');
    captureShareEntry('https://x/s/two/');
    expect(readShareToken(shareEntryHref())).toBe('two');
  });
});
