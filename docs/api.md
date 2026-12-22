# Calltrail HTTP contract

This is the contract between the server feature and the web app. Both sides are built against it, so change it first and the code second.

## Running

`calltrail serve <dir> [--port 4173] [--host 127.0.0.1]` analyses `<dir>`, starts the server and prints the URL. The server binds to the loopback interface by default.

## Endpoints

All payload types live in `src/features/graph`.

`GET /api/graph` returns a `Graph` as JSON. The graph is computed once at start-up. Its `root` holds only the name of the folder, so the full path stays on the server.

`GET /api/source?id=<symbolId>` returns a `SourceResponse`. The client sends only a symbol id taken from the graph, never a file path. The server looks the symbol up, reads the file named by the graph, and returns the lines from `symbol.line` to `symbol.endLine` joined with a newline. A missing `id` answers 400, an unknown id 404, a file that has become a link out of the folder 403, and a file that can no longer be read 500. All of them carry an `ErrorResponse`.

Every other path under `/api/` answers 404 with an `ErrorResponse`. Only `GET` and `HEAD` are accepted, anything else answers 405.

## The graph

`calltrail analyze <dir>` writes the same `Graph`, with the full path in `root`.

`symbols` are the functions, methods and classes of the project, plus a `<module>` for each file that uses something outside any function. An id is made of the file and the name, such as `src/api.ts#api.users.load`. When a name occurs again in the same file, `@<line>` is added to it.

`edges` lead from a symbol to what it uses, one for each place in the code. `resolution` is `resolved`, `external` (outside the project) or `unresolved`, and `to` is `null` unless the edge is resolved. `kind` says how the target is used:

| Kind | In the code |
| --- | --- |
| `call` | `save()` or `api.save()` |
| `new` | `new Cart()` |
| `render` | `<Card />`, a component used as JSX |
| `callback` | `onClick={save}` or `list.map(format)`, a function passed by reference |

## Static app

The server takes a `webRoot` directory. `GET /` serves `<webRoot>/index.html`, and any other path outside `/api/` serves the file at that path under `webRoot`, or answers 404. Paths that would leave `webRoot` answer 404. After `npm run build`, `dist/public/index.html` is the entry point and everything it references lives under `dist/public`.

## Safety rules for the server

The server accepts a request only when its `Host` header is `localhost`, `127.0.0.1`, `[::1]` or the address given with `--host`, followed by the port it listens on. Anything else answers 403, which blocks DNS rebinding. A wildcard such as `--host 0.0.0.0` adds no name to that list.

The server never reads a path that is not listed in the graph, and it never follows a symlink out of the analysed root. It sets `Cache-Control: no-store` on `/api/*` responses.

## URL state in the web app

The open trail is stored in the URL hash as symbol ids separated by commas, each encoded with `encodeURIComponent`, so a reload or a shared link restores the same panels.
