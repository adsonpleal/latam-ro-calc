import { ComponentType, useEffect, useReducer, useRef } from 'react';
import type { ApplicationServices } from '../services/application';

type Content = ComponentType<{ vm: any; services: ApplicationServices }>;

/**
 * A dialog's content as its own chunk, out of the startup bundle. It is fetched in the
 * background behind the optional prose, the last thing a visit loads, so the dialog opens as
 * it always did, and at once if the reader gets there first. It stays mounted from the first opening on, so closing it
 * still runs the dialog's own exit. A fetch that fails is tried again on the next opening,
 * and never reaches the rest of the page.
 */
export function onFirstOpen(load: () => Promise<{ Content: Content }>): Content {
  let Loaded: Content | null = null;
  let pending: Promise<void> | null = null;
  const fetchContent = () => pending ??= load().then(({ Content: Inner }) => { Loaded = Inner; }).catch((error) => {
    pending = null;
    console.error(error);
  });

  return function DeferredContent(props) {
    const isOpen = !!props.vm.visible;
    const wasOpened = useRef(false);
    wasOpened.current ||= isOpen;
    const [, repaint] = useReducer((count: number) => count + 1, 0);

    const { descriptions } = props.services.data;
    useEffect(() => descriptions.subscribe(() => void fetchContent()), [descriptions]);
    useEffect(() => {
      if (!isOpen || Loaded) return undefined;
      let isMounted = true;
      void fetchContent().then(() => { if (isMounted) repaint(); });
      return () => { isMounted = false; };
    }, [isOpen]);

    return wasOpened.current && Loaded ? <Loaded {...props} /> : null;
  };
}
