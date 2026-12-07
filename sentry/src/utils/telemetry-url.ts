/** Keeps origin and path, including hash-router paths, while removing URL credentials and parameters. */
export function sanitizeUrl(value: string): string {
  if (!value) return "";
  const [address = "", hash = ""] = value.split("#", 2);
  const path = address.split("?", 1)[0] ?? "";
  if (/^(?:data|blob|javascript):/i.test(path))
    return path.split(":", 1)[0] + ":";
  const clean = path.replace(/^((?:[\w+.-]+:)?\/\/)[^/]*@/, "$1");
  return (
    clean + (/^!?\//.test(hash) ? "#" + hash.split("?", 1)[0] : "")
  ).slice(0, 2048);
}

export function resolveUrl(value: string): string {
  try {
    const url = new URL(value, globalThis.location?.href);
    url.hash = "";
    return url.href;
  } catch {
    return value;
  }
}
