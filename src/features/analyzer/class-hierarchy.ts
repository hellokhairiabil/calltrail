import { Node } from 'ts-morph';
import type { ClassDeclaration, ClassExpression, SourceFile, Symbol } from 'ts-morph';
import { symbolOf } from './syntax.js';

type ClassNode = ClassDeclaration | ClassExpression;

export interface ClassHierarchy {
  /** True when a project class below the class or library type `base` has its own member `name`. */
  isOverriddenBelow(base: Symbol, name: string): boolean;
}

const declaresMember = (cls: ClassNode, name: string): boolean => cls.getInstanceMembers().some((member) => member.getName() === name);

/** Knows which project classes extend what, to tell when a method call may land on an override. */
export function indexClassHierarchy(files: SourceFile[]): ClassHierarchy {
  const collect = (): Map<Symbol, ClassNode[]> => {
    const below = new Map<Symbol, ClassNode[]>();
    for (const sf of files) {
      sf.forEachDescendant((node) => {
        if (!Node.isClassDeclaration(node) && !Node.isClassExpression(node)) return;
        const parent = node.getExtends()?.getExpression();
        const base = parent && symbolOf(parent);
        if (!base) return;
        const known = below.get(base);
        if (known) known.push(node);
        else below.set(base, [node]);
      });
    }
    return below;
  };

  let children: Map<Symbol, ClassNode[]> | undefined;
  const isOverriddenBelow = (base: Symbol, name: string): boolean => {
    children ??= collect();
    return (children.get(base) ?? []).some((cls) => {
      if (declaresMember(cls, name)) return true;
      const symbol = cls.getSymbol();
      return symbol !== undefined && isOverriddenBelow(symbol, name);
    });
  };
  return { isOverriddenBelow };
}
