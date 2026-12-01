import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Server code may render components from "use client" files, but it must not CALL their helper functions:
 * Next.js replaces them with references, so calling one fails at runtime with
 * "Attempted to call toMember() from the server but toMember is on the client" (a real production bug).
 * Unit and preview tests can't see it because only signed-in pages hit that path, so this test checks imports.
 */
const SRC = resolve(__dirname, "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !f.includes(".test.") ? [p] : [];
  });
}

const isClient = (p: string) => /^\s*["']use client["']/.test(readFileSync(p, "utf8"));

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/")
    ? join(SRC, spec.slice(2))
    : spec.startsWith(".")
      ? resolve(dirname(from), spec)
      : null;
  if (!base) return null;
  for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(c)) return c;
  }
  return null;
}

describe("server ↔ client boundary", () => {
  it("server files only import components (not functions) from 'use client' files", () => {
    const problems: string[] = [];
    for (const file of files(SRC).filter((f) => !isClient(f))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g)) {
        if (m[1]) continue; // `import type { … }` is erased
        const target = resolveImport(file, m[3]);
        if (!target || !isClient(target)) continue;
        const names = m[2]
          .split(",")
          .map((n) => n.trim())
          .filter((n) => n && !n.startsWith("type "))
          .map((n) => n.split(/\s+as\s+/)[0]);
        for (const n of names.filter((x) => /^[a-z]/.test(x))) {
          problems.push(`${file.slice(SRC.length + 1)} imports function "${n}" from client file ${m[3]}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
