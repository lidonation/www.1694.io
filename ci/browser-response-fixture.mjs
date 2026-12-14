import { cp, mkdtemp, rename, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";

// A production fixture build avoids Next dev HMR during repeated Cypress visits.
// Only the disposable copy gains a route; the real production tree stays intact.
export async function prepareResponseFixture(frontend) {
  const container = await mkdtemp(join(tmpdir(), "response-browser-"));
  const root = join(container, "frontend");
  const excluded = new Set([
    "node_modules",
    ".next",
    ".pnpm-store",
    "cache",
    "cypress",
  ]);
  try {
    await cp(frontend, root, {
      recursive: true,
      filter: (source) =>
        !excluded.has(relative(frontend, source).split(sep)[0]),
    });
    await symlink(
      join(frontend, "node_modules"),
      join(root, "node_modules"),
      "dir",
    );
    await symlink(
      join(dirname(frontend), "backend"),
      join(container, "backend"),
      "dir",
    );
    const route = join(root, "src/app/[locale]/dev/note-responses");
    await rename(join(route, "page.dev.tsx"), join(route, "page.tsx"));
    return root;
  } catch (error) {
    await rm(container, { recursive: true, force: true });
    throw error;
  }
}
