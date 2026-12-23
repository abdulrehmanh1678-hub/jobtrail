/** Parameters that only say where a visitor came from. `ref` is not here: many boards use it for the job's own number. */
const TRACKING = /^(utm_.+|gclid|fbclid|msclkid|dclid|igshid|mc_[ce]id|_hs.+|hsa_.+|trk|trkinfo|trackingid|refid|gh_src|lever-source(\[\])?|lever-origin|source)$/i;

/** Only web addresses get through, so a saved link can never be a `javascript:` or `file:` one. */
export function safeUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 4000) return '';
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
  url.username = '';
  url.password = '';
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name)) url.searchParams.delete(name);
  // A fragment is usually a scroll position, but some single-page sites keep the route there.
  if (!/^#!?\//.test(url.hash)) url.hash = '';
  return url.href;
}

/** Two addresses with the same key are the same job post. */
export function urlKey(value: string): string {
  const safe = safeUrl(value);
  if (!safe) return '';
  const url = new URL(safe);
  url.searchParams.sort();
  const host = url.host.replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  return `${host}${path}${url.search}${url.hash}`;
}

export function siteOf(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}
