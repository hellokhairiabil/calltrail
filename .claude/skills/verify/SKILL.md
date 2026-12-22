---
name: verify
description: Check calltrail end to end by building it and using the running app. Use after changing the web app, the server or the CLI.
---

No unit test imports the DOM code, so the running app is the proof that it works.

1. `npm run build`
2. Start `node dist/bin.js serve src/features/analyzer/__fixtures__/esm-basic --port 0` in the background. It prints a summary line, then the URL.
3. `curl <url>/api/graph` returns `symbols` and `edges`. `root` is the folder name, not a full path.
4. Open the URL in a browser tool and check:
   - Press `/`, type `run`, press Enter: one panel opens with the source and a Calls list.
   - Click `parseInput`: a second panel opens to the right.
   - Press Backspace: one panel again.
   - Reload: the same panel comes back.
   - The console has no errors.
5. Check the behaviour your change is about, including one case that should fail.
6. Stop the server.

With no browser tool, do steps 1 to 3 and report that the UI is unchecked.
