import type { Package } from './ecosystems.source';

/** Registries where projects publish. Others, such as Homebrew or Nix, hold copies made by others. */
export const REGISTRIES: ReadonlySet<string> = new Set([
  'npm',
  'cargo',
  'pypi',
  'maven',
  'hackage',
  'go',
  'nuget',
  'rubygems',
  'packagist',
  'pub',
  'hex',
]);

/** What ecosyste.ms calls a package that is gone. A deprecated one is still there and in use. */
const GONE: ReadonlySet<string> = new Set(['removed', 'unpublished']);

type Named = Pick<Package, 'ecosystem' | 'name'>;
export type Project = { name: string; url: string; language: string | null };

const plain = (name: string) => name.toLowerCase().replace(/[-_.]/g, '');
/** The `@scope` of an npm package, without the sign. */
export const npmScope = ({ ecosystem, name }: Named) =>
  ecosystem === 'npm' ? /^@([^/]+)\//.exec(name)?.[1] : undefined;
export const isSameAddress = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/**
 * Whether a package can be the project's at all. The Go proxy has every repository that
 * someone once asked it for, so a module counts only when the repository is written in Go.
 */
export function canBeOwn(
  { ecosystem, name, status }: Named & Pick<Package, 'status'>,
  project: Project,
) {
  if (GONE.has(status) || !REGISTRIES.has(ecosystem)) return false;
  if (ecosystem === 'maven') return !name.startsWith('org.webjars');
  if (ecosystem !== 'go') return true;
  const module = `github.com/${project.name}`.toLowerCase();
  return (
    project.language === 'Go' &&
    `${name.toLowerCase()}/`.startsWith(`${module}/`)
  );
}

/**
 * The packages that the project publishes itself, out of those that name its repository:
 * anyone can name it. The rules are in docs/specs/955-repository-reach.md.
 */
export function ownPackages(packages: Package[], project: Project): Package[] {
  const [owner, repository] = project.name.split('/').map(plain);
  const byOwner = ({ ecosystem, name, maintainers }: Package) => {
    if (ecosystem === 'go') return true;
    if (ecosystem === 'maven')
      return name
        .split(':')[0]
        .split('.')
        .some((part) => plain(part) === owner);
    const scope = npmScope({ ecosystem, name });
    return [scope ?? '', ...maintainers].some((by) => plain(by) === owner);
  };
  const byName = ({ name }: Package) =>
    [owner, repository].includes(plain(name));

  const possible = packages.filter((one) => canBeOwn(one, project));
  return [...new Set(possible.map(({ ecosystem }) => ecosystem))].flatMap(
    (ecosystem) => {
      const here = possible.filter((one) => one.ecosystem === ecosystem);
      const published = here.filter(byOwner);
      const certain = published.length ? published : here.filter(byName);
      const publishers = new Set(
        certain.flatMap(({ maintainers }) => maintainers),
      );
      return here.filter(
        (one) =>
          certain.includes(one) ||
          one.maintainers.some((login) => publishers.has(login)),
      );
    },
  );
}
