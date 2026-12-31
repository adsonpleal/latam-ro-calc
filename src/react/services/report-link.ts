/**
 * Hands the open build over to the issue tracker when somebody reports a problem.
 *
 * The "Reportar" links stay ordinary links. The build goes into the address at the moment of the
 * click, because the address rendered with the page would carry whatever was open back then, and
 * encoding a build on every change just to keep three links fresh would be work for nothing.
 *
 * It travels in the fragment: a fragment is never sent to a server, and the tracker keeps the
 * build where only the maintainers see it.
 */
export function attachBuildToReportLinks(
  target: Pick<Document, 'addEventListener' | 'removeEventListener'>,
  reportUrl: string,
  currentBuildUrl: () => string | null,
): () => void {
  const onClick = (event: Event): void => {
    const origin = event.target as Element | null;
    const link = origin?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link || link.href.split('#')[0] !== reportUrl) return;
    let build: string | null = null;
    try {
      build = currentBuildUrl();
    } catch (error) {
      // A build that cannot be encoded may be the very thing being reported.
      console.error(error);
    }
    link.href = build ? `${reportUrl}#build=${encodeURIComponent(build)}` : reportUrl;
  };
  // `auxclick` is the middle button. Capture, so it runs before anything can stop the event.
  for (const type of ['click', 'auxclick']) target.addEventListener(type, onClick, true);
  return () => {
    for (const type of ['click', 'auxclick']) target.removeEventListener(type, onClick, true);
  };
}
