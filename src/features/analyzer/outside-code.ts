import { Node, SyntaxKind, ts } from 'ts-morph';
import type { Symbol } from 'ts-morph';
import type { Packages } from './packages.js';
import { toPosix } from './paths.js';
import { loadedModule, symbolOf, unwrap } from './syntax.js';
import type { Writes } from './writes.js';

/** Tells code outside the project (packages, built-ins, `declare`) from code that is merely unknown. */
export interface OutsideCode {
  /** True for a piece of code that is not part of the project. */
  contains(node: Node): boolean;
  /** True when only outside code declares the symbol. */
  declares(symbol: Symbol): boolean;
  /** True for `z` and `z.string` when `z` comes from a package, whether or not that is installed. */
  isPackageExport(expression: Node): boolean;
  /** True for a method that library objects bring themselves, unlike a callback somebody puts on them. */
  isLibraryMethod(symbol: Symbol): boolean;
  /** True when calling the expression runs a function that outside code made, such as the `setOpen` of `useState()`. */
  makesFunction(expression: Node): boolean;
}

/** True for code that only describes something defined elsewhere: `declare function f(): void`. */
const isAmbient = (declaration: ts.Node): boolean => {
  for (let node: ts.Node | undefined = declaration; node; node = node.parent) {
    // On a class field `declare` only narrows the type, the value still comes from the parent class.
    if (ts.isPropertyDeclaration(node) || !ts.canHaveModifiers(node)) continue;
    if (ts.getModifiers(node)?.some((modifier) => modifier.kind === SyntaxKind.DeclareKeyword)) return true;
  }
  return false;
};

/** The value a variable starts with. For `const { a: [b] } = x`, that of `b` is `x`. */
const initializerOf = (declaration: Node): Node | undefined => {
  let node: Node | undefined = declaration;
  while (Node.isBindingElement(node)) node = node.getParent().getParent();
  return Node.isVariableDeclaration(node) ? node.getInitializer() : undefined;
};

/** The `'zod'` in `import { z } from 'zod'` and `const { z } = require('zod')`, for the name `z`. */
const importedFrom = (name: Node): string | undefined => {
  const declaration = name.getSymbol()?.getDeclarations()[0];
  const statement = declaration?.getFirstAncestorByKind(SyntaxKind.ImportDeclaration);
  if (statement) return statement.getModuleSpecifierValue();
  const initializer = declaration && initializerOf(declaration);
  const call = initializer && unwrap(initializer);
  return Node.isCallExpression(call) ? loadedModule(call)?.getLiteralText() : undefined;
};

export function createOutsideCode(root: string, writes: Writes, packages: Packages): OutsideCode {
  const isOutside = (declaration: ts.Node): boolean => {
    const file = declaration.getSourceFile();
    const path = toPosix(file.fileName);
    return file.isDeclarationFile || !path.startsWith(`${root}/`) || path.slice(root.length).includes('/node_modules/') || isAmbient(declaration);
  };

  const declares = (symbol: Symbol): boolean => {
    const declarations = symbol.compilerSymbol.declarations ?? [];
    return declarations.length > 0 && declarations.every(isOutside);
  };

  const known = new Map<Node, boolean>();
  /** True when the value comes out of outside code: `console`, `useRouter()`, `z.string().min`. */
  const makes = (expression: Node): boolean => {
    const node = unwrap(expression);
    let result = known.get(node);
    if (result === undefined) {
      known.set(node, false); // A value defined in terms of itself comes from nowhere.
      result = trace(node);
      known.set(node, result);
    }
    return result;
  };
  const trace = (node: Node): boolean => {
    if (Node.isPropertyAccessExpression(node) || Node.isElementAccessExpression(node) || Node.isCallExpression(node) || Node.isNewExpression(node) || Node.isAwaitExpression(node)) {
      return makes(node.getExpression());
    }
    const symbol = Node.isIdentifier(node) ? symbolOf(node) : undefined;
    if (!symbol) return false;
    const [declaration, ...others] = symbol.getDeclarations();
    if (!declaration || writes.isRewritten(symbol, declaration)) return false;
    if (declares(symbol)) return true;
    if (others.length > 0) return false;
    const initializer = initializerOf(declaration);
    return initializer !== undefined && makes(initializer);
  };

  return {
    contains: (node) => isOutside(node.compilerNode),
    declares,
    isPackageExport(expression) {
      let node = unwrap(expression);
      while (Node.isPropertyAccessExpression(node)) node = unwrap(node.getExpression());
      const specifier = Node.isIdentifier(node) ? importedFrom(node) : undefined;
      return specifier !== undefined && packages.isInstalled(specifier, node.getSourceFile().getFilePath());
    },
    isLibraryMethod: (symbol) =>
      declares(symbol) &&
      (symbol.compilerSymbol.declarations ?? []).every((d) => (ts.isMethodSignature(d) || ts.isMethodDeclaration(d) || ts.isFunctionDeclaration(d)) && !('questionToken' in d && d.questionToken)),
    makesFunction(expression) {
      if (!makes(expression)) return false;
      // Outside code also hands project functions back, as `_.sample([f, g])` and `useRef(f).current` do.
      const type = expression.getType().getNonNullableType();
      const signatures = [...type.getCallSignatures(), ...type.getConstructSignatures()].map((s) => s.compilerSignature.declaration);
      return signatures.length > 0 && signatures.every((declaration) => declaration !== undefined && isOutside(declaration));
    },
  };
}
