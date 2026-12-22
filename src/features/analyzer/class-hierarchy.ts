import { Node, SyntaxKind } from 'ts-morph';
import type { SourceFile, Symbol } from 'ts-morph';
import type { OutsideCode } from './outside-code.js';
import { isClassNode, symbolOf, unwrap } from './syntax.js';
import type { ClassNode } from './syntax.js';
import type { ValueTracer } from './value-tracer.js';

export interface ClassHierarchy {
  /** True when a project class below the class or library type `base` may have its own member `name`. */
  isOverriddenBelow(base: Symbol, name: string, isStatic: boolean): boolean;
}

const declaresMember = (cls: ClassNode, name: string, isStatic: boolean): boolean =>
  (isStatic ? cls.getStaticMembers() : cls.getInstanceMembers()).some((member) => member.getName() === name);

/** The `F` in `F.prototype`. */
const prototypeOwner = (node: Node | undefined): Symbol | undefined =>
  Node.isPropertyAccessExpression(node) && node.getName() === 'prototype' ? symbolOf(node.getExpression()) : undefined;

interface Family {
  children: Map<Symbol, ClassNode[]>;
  /** Classes such as the one in `(Base) => class extends Base {}`, which may extend any class. */
  mixins: ClassNode[];
  /** Constructor functions whose prototype another one builds on, as `inherits(Dog, Animal)` does. */
  models: Set<Symbol>;
  /** The constructor functions that have a member of a name on their prototype. */
  prototypeMembers: Map<string, Set<Symbol>>;
}

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const known = map.get(key);
  if (known) known.add(value);
  else map.set(key, new Set([value]));
}

/** Knows which project classes extend what, to tell when a method call may land on an override. */
export function indexClassHierarchy(files: SourceFile[], tracer: Pick<ValueTracer, 'valueOf'>, outside: Pick<OutsideCode, 'names'>): ClassHierarchy {
  const addClass = (family: Family, cls: ClassNode): void => {
    const parent = cls.getExtends()?.getExpression();
    if (!parent) return;
    const value = tracer.valueOf(parent);
    const base = isClassNode(value) ? value.getSymbol() : value && outside.names(value) ? symbolOf(value) : undefined;
    if (!base) family.mixins.push(cls);
    else family.children.set(base, [...(family.children.get(base) ?? []), cls]);
  };

  /** Inheritance from before there were classes: `Dog.prototype = Object.create(Animal.prototype)`. */
  const addPrototypes = (family: Family, node: Node): void => {
    if (Node.isCallExpression(node)) {
      const [first, second] = node.getArguments();
      const callee = node.getExpression().getText();
      const model = callee === 'Object.create' ? prototypeOwner(first) : callee === 'Object.setPrototypeOf' ? prototypeOwner(second) : undefined;
      if (model) family.models.add(model);
      const parent = /(^|\.)inherits$/.test(callee) && second ? symbolOf(second) : undefined;
      if (parent) family.models.add(parent);
    } else if (Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
      const target = node.getLeft();
      const value = unwrap(node.getRight());
      const parent = prototypeOwner(target) && Node.isNewExpression(value) ? symbolOf(value.getExpression()) : undefined;
      if (parent) family.models.add(parent);
      const owner = Node.isPropertyAccessExpression(target) ? prototypeOwner(target.getExpression()) : undefined;
      if (owner && Node.isPropertyAccessExpression(target)) addTo(family.prototypeMembers, target.getName(), owner);
    }
  };

  const collect = (): Family => {
    const family: Family = { children: new Map(), mixins: [], models: new Set(), prototypeMembers: new Map() };
    for (const sf of files) {
      sf.forEachDescendant((node) => {
        if (isClassNode(node)) addClass(family, node);
        else addPrototypes(family, node);
      });
    }
    return family;
  };

  let family: Family | undefined;
  const isOverriddenBelow = (base: Symbol, name: string, isStatic: boolean): boolean => {
    family ??= collect();
    if (family.mixins.some((cls) => declaresMember(cls, name, isStatic))) return true;
    if (family.models.has(base) && [...(family.prototypeMembers.get(name) ?? [])].some((owner) => owner !== base)) return true;
    return (family.children.get(base) ?? []).some((cls) => {
      if (declaresMember(cls, name, isStatic)) return true;
      const symbol = cls.getSymbol();
      return symbol !== undefined && isOverriddenBelow(symbol, name, isStatic);
    });
  };
  return { isOverriddenBelow };
}
