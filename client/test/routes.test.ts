import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { generateRoutes } from "../plugins/page-routes.ts";

test("generated routes keep distinct component names for colliding directory names", (t) => {
  const root = mkdtempSync(join(tmpdir(), "dashboard-routes-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ["", "a-b", "a/b", "123"]) {
    mkdirSync(join(root, "pages", name), { recursive: true });
    writeFileSync(join(root, "pages", name, "page.tsx"), "");
  }
  const output = join(root, "generated", "routes.tsx");
  generateRoutes(join(root, "pages"), output);
  const code = readFileSync(output, "utf8");
  const identifiers = [...code.matchAll(/const (\w+) = lazy/g)].map(
    (match) => match[1],
  );
  assert.equal(new Set(identifiers).size, 4);
  for (const path of ["/", "/a-b", "/a/b", "/123"])
    assert(code.includes("path: " + JSON.stringify(path)));
});
