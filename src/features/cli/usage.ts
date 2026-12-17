export const USAGE = `Usage: calltrail <command> [options]

Commands:
  analyze <dir> [-o file] [--include glob]... [--exclude glob]... [--include-tests]
      Print the call graph of <dir> as JSON (or write it to a file).
  serve <dir> [--port 4173] [--host 127.0.0.1] [--include glob]... [--exclude glob]... [--include-tests] [--web-root dir]
      Analyse <dir> and serve the browser app on a local server.

Options:
  --include-tests  Keep test files (test/, tests/, __tests__/, *.test.*, *.spec.*), skipped by default.
  -h, --help     Show this help.
  --version      Show the version.
`;
