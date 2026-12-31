import type { LoaderContext } from "webpack";
import { transformDisplayName } from "./react-display-name.ts";

export default function reactDisplayNameLoader(
  this: LoaderContext<Record<string, never>>,
  source: string,
): string | undefined {
  const result = transformDisplayName(source, this.resourcePath);
  if (!result) return source;
  this.callback(null, result.code, result.map ?? undefined);
}
