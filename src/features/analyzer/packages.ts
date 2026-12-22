import { readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';

interface Manifest {
  name?: string;
  dependencies: Record<string, string>;
}

export interface Packages {
  /** True when an import names a module of Node or a package some package.json installs from elsewhere. */
  isInstalled(specifier: string, importer: string): boolean;
}

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
/** Versions that point at a folder of the same repository instead of a registry. */
const LOCAL_VERSION = /^(workspace|file|link|portal):/;

/** `zod` for `zod/v4` and `@acme/ui` for `@acme/ui/button`. Undefined for paths and aliases such as `@/lib`. */
const packageName = (specifier: string): string | undefined => /^(@[\w.~-]+\/)?[\w~-][\w.~-]*(?=\/|$)/.exec(specifier)?.[0];

function readManifest(folder: string): Manifest | undefined {
  try {
    const json: unknown = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const fields = json as Record<string, unknown>;
    const name = typeof fields['name'] === 'string' ? fields['name'] : undefined;
    return { name, dependencies: Object.assign(Object.create(null), ...DEPENDENCY_FIELDS.map((field) => fields[field])) as Record<string, string> };
  } catch {
    return undefined; // Missing or broken: it tells us nothing.
  }
}

/** Reads package.json files, so that packages are recognised even before anybody ran `npm install`. */
export function readPackages(files: readonly string[]): Packages {
  const manifests = new Map<string, Manifest | undefined>();
  /** The package.json files that apply to a folder, nearest first. */
  const manifestsFor = (folder: string): Manifest[] => {
    if (!manifests.has(folder)) manifests.set(folder, readManifest(folder));
    const own = manifests.get(folder);
    const parent = path.dirname(folder);
    const above = parent === folder ? [] : manifestsFor(parent);
    return own ? [own, ...above] : above;
  };

  let ownNames: Set<string | undefined> | undefined;
  return {
    isInstalled(specifier, importer) {
      if (isBuiltin(specifier)) return true;
      const name = packageName(specifier);
      if (!name) return false;
      const version = manifestsFor(path.dirname(importer)).map((manifest) => manifest.dependencies[name]).find((v) => v !== undefined);
      if (version === undefined || LOCAL_VERSION.test(version)) return false;
      // npm workspaces list their own packages with ordinary versions, so look at who they are too.
      ownNames ??= new Set([...new Set(files.map((file) => path.dirname(file)))].map((folder) => manifestsFor(folder)[0]?.name));
      return !ownNames.has(name);
    },
  };
}
