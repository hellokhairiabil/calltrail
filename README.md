# calltrail

Read JavaScript, TypeScript and React by following the calls. Pick a function and its source opens in a panel. Click anything it calls, or a component it renders, and that opens in the next panel to the right, so the path you took stays on screen.

calltrail analyses a folder with the TypeScript compiler's own name resolution, serves the result on your machine, and shows it in the browser. Nothing leaves your computer.

![Three panels following app.handle, app.enabled and app.set in Express](docs/screenshot.png)

## Run it

```sh
git clone https://github.com/hellokhairiabil/calltrail
cd calltrail
npm install
npm run build
node dist/bin.js serve path/to/your/project
```

Then open the address it prints (`http://127.0.0.1:4173` by default).

If you can, install the dependencies of that project first. calltrail works without them too, but the types in a package say what its functions return, so fewer calls stay unresolved.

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
- Left out are type declarations (`.d.ts`), JavaScript that lies next to the TypeScript it was compiled from, and folders that start with a dot, such as `.next`.
- Import aliases such as `@/lib/db` are followed as the nearest `tsconfig.json` or `jsconfig.json` defines them, in the folder of the file or any folder above it. Several apps in one repository can each have their own `@/`. An alias that only a bundler config defines is not known. Add it to a `jsconfig.json` too.

## Using it

- Press `/` to search for a function, component, class or method. Results are ranked by name, then by path.
- Functions go by the name the code uses for them: `api.users.load` for one in a top-level object, `Row` for `const Row = memo(() => …)`, and `default` for a default export without a name.
- Click a call, or move with the arrow keys and press `Enter` or `→`, to open it as the next panel. Panels to its right are replaced.
- A component that is rendered is listed as its tag, `<Card>`. A function that is only handed over, as in `onClick={save}` or `list.map(format)`, is marked "by reference".
- **Used by** lists who calls, renders or hands over the current function. Picking one walks the trail up a step.
- `←` or `Backspace` closes the last panel. `Esc` leaves the search box.
- Hovering a call highlights the lines in the source where it happens.
- The filters at the top hide calls to code outside the project, calls that could not be resolved, functions only passed by reference, and `<module>` entries, which stand for the code a file runs outside any function. Filters only change what lists show.
- The open trail lives in the URL, so a reload or a shared link brings it back.

## What it shows, and what it will not guess

Every call is one of three things, and the app says which:

- **Resolved**: there is one function or method it can lead to, and it is inside your project. It is a link you can follow.
- **Outside the project**: it points into a package, one of Node's own modules, a built-in such as `Math.max`, or a file outside the folder you picked. A package that is listed in `package.json` counts even when it is not installed.
- **Could not resolve**: the target depends on a value the code does not fix, for example a callback parameter, a component that arrives as a prop, a choice (`const h = ready ? start : wait; h()`), a variable that is assigned again (`let h = a; if (x) h = b; h()`), a property assigned in more than one place, or a method on a value that could be one of several classes or whose type is unknown. These are listed, not linked. Showing one guess as a fact would be worse than showing nothing.

A component used as JSX, `<Card />`, is followed like a call, and a class component leads to its `render` method. HTML elements and custom elements are left out. A function that is handed over is only listed when it is clear which one it is, so passing on a prop is not.

A value is followed through names, objects, destructuring, `await`, `bind` and functions that can only return one thing. After `const { open } = useDialog()`, the call `open()` leads to the `open` inside `useDialog`.

In TypeScript files the types you write are trusted. With `svc: Service`, `svc.run()` leads to `Service.run`, unless a class in the project overrides `run`. A method called on an interface stays unresolved, whoever implements it. In JavaScript files the type of a parameter is not trusted, even when a comment states it.

A project written without type information resolves fewer method calls than a typed one. That is a limit of static analysis, not a bug.

### Known gaps

The analysis is approximate. It does not follow these yet:

- Getters, setters and `super()` calls. The code inside a getter counts as part of its class.
- Functions written in an object that is not itself a top-level constant, such as `return { load() {} }` or `createRouter({ load() {} })`. They count as part of the code around them, and calls to them stay unresolved.
- What a wrapper returns when it gets a function by name, such as `debounce(save)` or `withAuth(Page)`. React's own wrappers, such as `memo(Page)`, are followed.
- `lazy(() => import('./page'))`. A lazy `<Page />` leads to this line, not on into the file.
- `this.method()` in a plain function, and methods of requests, responses and other parameters whose type the code never states. Most of an Express app in plain JavaScript stays "could not resolve".
- Functions stored with `=`, such as `button.onclick = save`, and classes that are handed over, such as `register(Cart)`. They are not listed as passed by reference.
- Packages in the same repository whose `package.json` points at built files, unless `paths` in a `tsconfig.json` leads to their source.
- Whatever is decided while the program runs: `table[name]()`, `eval`, and `require` with a computed path.

One gap can make a link wrong. A property written under a computed name, as in `table[name] = stop`, goes unnoticed, so `table.run()` still leads to the function that was there first.

Speed is bounded by the TypeScript checker, which does most of the work. On a laptop-class machine with two cores, the 142 files of the `express` repository take about 4 seconds with tests and about 1 second without them. The graph is computed once, when `serve` starts.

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
