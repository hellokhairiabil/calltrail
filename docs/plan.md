# Calltrail plan

Calltrail lets you read JavaScript, TypeScript and React by following calls. You pick an entry point, and each call you follow opens in a new panel to the right, so the path through the code stays on one screen.

## Architecture

The code is organised by feature. Each feature is one folder with its own code, tests and an `index.ts` that is its only public door. A feature never imports files from inside another feature.

## Features, in the order they are built

1. graph holds the data model: symbols, edges and the graph that joins them.
2. analyzer reads a JavaScript or TypeScript project with ts-morph and produces the graph. It loads the files, indexes every function, method and class, resolves what each call, component and passed function leads to, and records the edges.
3. cli adds the `calltrail` command with an `analyze` subcommand that prints the graph as JSON.
4. source reads the source text of one symbol from the analyzed project and refuses any path outside it.
5. server serves the graph, the source and the web app on localhost.
6. web is the browser app: entry point search, stacked panels, source view, the list of what uses a function, noise filters and keyboard navigation.
7. docs covers the README and the known limits.

## Honest limits

JavaScript is dynamic, so the graph is an approximation. A call that cannot be resolved with confidence is marked as unresolved and is never guessed. Computed calls such as `handlers[key]()`, functions that arrive as a parameter, a prop or a context value, variables that can hold one of several functions, and methods of a value of which only an interface or the type `any` is known all stay unresolved. The README lists the known gaps.

## Next

Found while checking version 0.2.0 on real projects, the most useful for React and TypeScript first:

1. Follow functions that come out of `useMemo`, and calls by a quoted name such as `can['edit']()`.
2. Give a function inside a wrapped default export, such as `export default withAuth(function middleware() {})`, an entry of its own.
3. List classes that are handed over, as NestJS modules do with their controllers.
4. Give classes written as an expression an entry of their own.
5. Prefer a JavaScript file over the `.d.ts` next to it.
6. Notice exports that are assigned twice, and plain scripts that share a global name.
7. Keep the method name when the text of a long call is shortened.
