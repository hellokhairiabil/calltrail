# calltrail

Read JavaScript, TypeScript and React by following the calls. Pick a function and its source opens in a panel. Click anything it calls, or a component it renders, and that opens in the next panel to the right, so the path you took stays on screen.

calltrail analyses a folder with the TypeScript compiler's own name resolution, serves the result on your machine, and shows it in the browser. Nothing leaves your computer.

![Three panels following a Next.js project from the SignInPage page to the Login component and the signIn action](docs/screenshot.png)

[Try the demo](https://calltrail.hello-khairiabil.workers.dev), which follows a Next.js project and needs nothing installed.

## Run it

```sh
git clone https://github.com/hellokhairiabil/calltrail
cd calltrail
npm install
npm run build
node dist/bin.js serve path/to/your/project
```

Then open the address it prints (`http://127.0.0.1:4173` by default).

If you can, install the dependencies of that project first. calltrail works without them too, but the types in a package say what its functions return, so with them fewer calls stay unresolved.

Other commands:

```sh
node dist/bin.js analyze path/to/project -o graph.json   # the call graph as JSON
node dist/bin.js --help
```

| Option | Meaning |
| --- | --- |
| `--port 4173` | Port for `serve`. `0` picks a free one. |
| `--host 127.0.0.1` | Address for `serve`. Requests whose `Host` header does not match are refused. |
| `--include glob` | Files to read, relative to the folder, such as `'src/**'`. Repeatable. Default: every `.js .jsx .mjs .cjs .ts .tsx .mts .cts`. |
| `--exclude glob` | Files to skip. Repeatable. Replaces the defaults (`node_modules`, `dist`, `build`, `coverage`, `*.min.js` and test files). |
| `--include-tests` | Keep test files (`test/`, `tests/`, `__tests__/`, `*.test.*`, `*.spec.*`). They are skipped by default because harness calls such as `it` and `describe` bury the code under test. |

### What it reads

- JavaScript and TypeScript go into one graph, so a call from one into the other is a link like any other.
- Left out are type declarations (`.d.ts`), JavaScript next to the TypeScript it was compiled from, and folders that start with a dot, such as `.next`.
- Import aliases such as `@/lib/db` come from the nearest `tsconfig.json` or `jsconfig.json`, at or above each file, so every app in a repository can have its own `@/`. An alias that only a bundler config defines is not known. Add it to a `jsconfig.json` too.

## Using it

- Press `/` to search for a function, component, class or method. Results are ranked by name, then by path.
- Functions go by the name they are used by: `api.users.load` for one in a top-level object, `Row` for `const Row = memo(() => …)`, and `default` for a default export without a name.
- Click a call, or move with the arrow keys and press `Enter` or `→`, to open it as the next panel. Panels to its right are replaced.
- A component that is rendered is listed as its tag, `<Card>`. A function that is only handed over, as in `onClick={save}`, `list.map(format)` or `return { open }`, is marked "by reference".
- **Used by** lists who calls, renders or hands over the current function. Picking one walks the trail up a step.
- `←` or `Backspace` closes the last panel. `Esc` leaves the search box.
- Hovering a call highlights the lines in the source where it happens.
- The filters at the top hide calls to code outside the project, calls that could not be resolved, functions only passed by reference, and `<module>`, the code a file runs outside any function. Filters only change what lists show.
- The open trail lives in the URL, so a reload or a shared link brings it back.

## What it shows, and what it will not guess

Every call is one of three things, and the app says which:

- **Resolved**: there is one function or method it can lead to, and it is inside your project. It is a link you can follow.
- **Outside the project**: it points into a package, one of Node's own modules, a built-in such as `Math.max`, or a file outside the folder you picked. A package that is listed in `package.json` counts even when it is not installed.
- **Could not resolve**: the target depends on a value the code does not fix. It may be a function or component that arrives as a parameter, a prop or a context value, a choice (`const h = ready ? start : wait; h()`), a variable or property that is assigned again, or a method on a value whose type is unknown or could be one of several classes. These are listed, not linked. Showing one guess as a fact would be worse than showing nothing.

`<Card />` is followed like a call, and a class component leads to its `render` method. HTML elements and custom elements are left out. A function that is handed over is only listed when it is clear which one it is.

A value is followed through names, objects, destructuring, `await`, `bind` and functions that can only return one thing. After `const { open } = useDialog()`, the call `open()` leads to the `open` inside `useDialog`.

In TypeScript files the types you write are trusted. With `svc: Service`, `svc.run()` leads to `Service.run`, unless a class in the project overrides `run`. If `Service` is an interface, the call stays unresolved, whoever implements it. In JavaScript files the type of a parameter is not trusted, even when a comment states it, so a project without types resolves fewer method calls than a typed one. That is a limit of static analysis, not a bug.

### Known gaps

The analysis is approximate. It does not follow these yet:

- Getters, setters and `super()` calls.
- Functions written in an object that is not itself a top-level constant, such as `return { load() {} }` or `createRouter({ load() {} })`. They count as part of the code around them, and calls to them stay unresolved.
- What a wrapper makes of a function it gets by name, such as `debounce(save)` or `withAuth(Page)`. React's own wrappers, such as `memo(Page)`, are followed.
- `lazy(() => import('./page'))`. A lazy `<Page />` leads to this line at most, not on into the file.
- `this.method()` in a plain function, and methods of parameters whose type the code never states, such as `req` and `res`. Most of an Express app in plain JavaScript stays "could not resolve".
- Functions stored with `=`, such as `button.onclick = save`, and classes that are handed over. They are not listed as passed by reference.
- Packages in the same repository whose `package.json` points at built files, unless `paths` in a `tsconfig.json` leads to their source.
- Classes written as an expression, such as `module.exports = class { … }`. They have no entry of their own.
- Calls by a quoted name, such as `can['edit']()`, and functions that come out of `useMemo`.
- Whatever is decided while the program runs: `table[name]()`, `eval`, and `require` with a computed path.

A few things can make a link wrong, because calltrail does not notice them:

- A member written under a computed name, as in `table[name] = stop`, and a prototype that changes while the program runs.
- A method that another object borrows. `this` is taken to be the object or class the method is written in.
- An object that only has the shape of a class. With `svc: Service`, it is taken for a real `Service`.
- A constant that holds what a wrapper returns, as in `const save = debounce(() => …)`. It leads to the function inside.
- An export that is assigned in two places, and a plain script whose function is named like a browser global, such as `open`.
- JavaScript with a handwritten `.d.ts` next to it. Calls into it are listed as outside the project.

Speed is bounded by the TypeScript checker, which does most of the work. On a laptop-class machine with two cores, the 142 files of the `express` repository take about 5 seconds with tests and about 2 seconds without them. The graph is computed once, when `serve` starts.

## How it is built

TypeScript, Node 22, one runtime dependency (`ts-morph`), and a browser app with no framework.

The code is split by feature. Each feature is a folder with its code, its tests and an `index.ts` that is its only public door. Features never import files from inside another feature.

```
src/features/
  graph/      the data model: symbols, edges, resolution states
  analyzer/   reads a folder and produces a graph
  source/     reads one symbol's lines, and only from files inside the analysed folder
  server/     local HTTP server for the graph, the source and the app
  cli/        the command line
src/web/
  features/   api, source-store, graph-view, trail, entry-search, panel, source-view, filters, keyboard, url-state
  app/        the one place that wires them together
```

`npm run build:demo` builds `dist/demo`, the app with one recorded project in it. It needs no server, so any host for plain files can serve it. `wrangler.jsonc` sets it up for Cloudflare.

The HTTP contract between the server and the app is in [`docs/api.md`](docs/api.md). The plan and its limits are in [`docs/plan.md`](docs/plan.md).

### Safety

The server only answers requests for the symbols in the graph, reads only files inside the analysed folder (symlinks that leave it are refused), refuses a `Host` header that is not its own address, and sends no absolute paths to the browser.

### Tests

```sh
npm test            # unit, property and end-to-end tests
npm run typecheck   # both TypeScript configs
```

Several suites are generative with a seeded random generator, and a failure prints its seed so it can be replayed. The analyzer is tested against programs generated with known call structure, so a call that should stay unresolved does not quietly turn into a guess.

## License

MIT
