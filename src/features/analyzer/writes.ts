import type { Node, SourceFile, Symbol } from 'ts-morph';
import { writesIn } from './assignments.js';
import type { Write } from './assignments.js';
import { unwrap } from './syntax.js';

export interface Writes {
  /** True when anything besides `declaration` assigns to the variable or property, in any file. */
  isRewritten(symbol: Symbol, declaration: Node): boolean;
}

const sameSymbol = (a: Symbol, b: Symbol): boolean => {
  if (a === b) return true;
  const declaration = a.getValueDeclaration();
  return declaration !== undefined && declaration === b.getValueDeclaration();
};

const hits = ({ name, owner, symbol }: Write, wanted: Symbol): boolean => {
  // In a JavaScript class `this.m = f` declares a second `m` next to a method of that name, so ask the type too.
  const written = [symbol(), owner && unwrap(owner).getType().getProperty(name)];
  return written.some((other) => other !== undefined && sameSymbol(other, wanted));
};

/** Finds assignments, so a name that is written after its declaration is never taken for a constant. */
export function trackWrites(files: SourceFile[]): Writes {
  const collect = (): Map<string, Write[]> => {
    const byName = new Map<string, Write[]>();
    for (const write of files.flatMap((file) => [...writesIn(file)])) {
      const known = byName.get(write.name);
      if (known) known.push(write);
      else byName.set(write.name, [write]);
    }
    return byName;
  };

  let writes: Map<string, Write[]> | undefined;
  return {
    isRewritten(symbol, declaration) {
      writes ??= collect();
      return (writes.get(symbol.getName()) ?? []).some(
        (write) => write.target !== declaration && write.target.getParent() !== declaration && hits(write, symbol),
      );
    },
  };
}
