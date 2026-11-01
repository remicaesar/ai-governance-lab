/** Appends ws=<key> to an internal href so a link always names the workspace it belongs to. */
export function wsHref(href: string, key: string): string {
  const [base, hash] = href.split("#");
  return `${base}${base.includes("?") ? "&" : "?"}ws=${encodeURIComponent(key)}${hash !== undefined ? `#${hash}` : ""}`;
}
