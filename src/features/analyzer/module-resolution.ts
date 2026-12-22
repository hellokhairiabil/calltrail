import path from 'node:path';
import { ts } from 'ts-morph';
import type { ResolutionHostFactory } from 'ts-morph';

/** Checked in this order in every folder, as editors do. */
const CONFIG_FILES = ['tsconfig.json', 'jsconfig.json'];

const hasAliases = (options: ts.CompilerOptions): boolean => options.paths !== undefined || options.baseUrl !== undefined;

/** The compiler options of a config with everything it extends, or none when it cannot be read. */
function readConfig(file: string, host: ts.ModuleResolutionHost): ts.ParsedCommandLine {
  const { config = {} } = ts.readConfigFile(file, (name) => host.readFile(name));
  const parseHost: ts.ParseConfigHost = {
    useCaseSensitiveFileNames: ts.sys.useCaseSensitiveFileNames,
    fileExists: (name) => host.fileExists(name),
    readFile: (name) => host.readFile(name),
    readDirectory: () => [], // Only the options matter, so do not search for the files it covers.
  };
  return ts.parseJsonConfigFileContent(config, parseHost, path.dirname(file), undefined, file);
}

/** The options that decide where imports lead for the files a config covers. */
function readAliases(file: string, host: ts.ModuleResolutionHost): ts.CompilerOptions {
  const { options, projectReferences = [] } = readConfig(file, host);
  if (hasAliases(options)) return options;
  // Vite splits its config into `tsconfig.app.json` and friends. Configs in other folders cover their own files.
  const siblings = projectReferences.map((reference) => reference.path).filter((other) => path.dirname(other) === path.dirname(file) && host.fileExists(other));
  return siblings.map((other) => readConfig(other, host).options).find(hasAliases) ?? options;
}

/**
 * Resolves each import with the aliases of the config nearest to the importing file. One set of aliases
 * for the whole folder would not do: two apps in one repository often both use `@/…`, and an import in
 * one of them would end up in the other.
 */
export const resolveByNearestConfig: ResolutionHostFactory = (host, getBaseOptions) => {
  const perFolder = new Map<string, ts.CompilerOptions>();
  const caches = new Map<ts.CompilerOptions, ts.ModuleResolutionCache>();

  const optionsFor = (folder: string): ts.CompilerOptions => {
    let options = perFolder.get(folder);
    if (!options) {
      const config = CONFIG_FILES.map((name) => path.join(folder, name)).find((file) => host.fileExists(file));
      const parent = path.dirname(folder);
      if (config) options = { ...readAliases(config, host), ...getBaseOptions(), traceResolution: false };
      else options = parent === folder ? getBaseOptions() : optionsFor(parent);
      perFolder.set(folder, options);
    }
    return options;
  };

  const cacheFor = (options: ts.CompilerOptions): ts.ModuleResolutionCache => {
    let cache = caches.get(options);
    if (!cache) {
      cache = ts.createModuleResolutionCache(ts.sys.getCurrentDirectory(), (name) => (ts.sys.useCaseSensitiveFileNames ? name : name.toLowerCase()), options);
      caches.set(options, cache);
    }
    return cache;
  };

  return {
    resolveModuleNames(names, importer) {
      // Packages may ship a tsconfig.json of their own, which says nothing about how they are imported.
      const options = importer.includes('/node_modules/') ? getBaseOptions() : optionsFor(path.dirname(importer));
      return names.map((name) => ts.resolveModuleName(name, importer, options, host, cacheFor(options)).resolvedModule);
    },
  };
};
