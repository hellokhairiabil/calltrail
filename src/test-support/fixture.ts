import { fileURLToPath } from 'node:url';

/** Absolute path of an analyzer fixture project. Shared by tests so no feature reaches into another's files. */
export const fixture = (name: string): string =>
  fileURLToPath(new URL(`../features/analyzer/__fixtures__/${name}`, import.meta.url));
