# discord-storyboard

Two kinds of work happen here.

**Making a bot's screens.** Use the tools of the `storyboard` MCP server (`http://localhost:5190/mcp`) and read [docs/mcp-guide.md](docs/mcp-guide.md) first. Projects are under `projects/`; leave the editor's own source alone. If the tools are missing, ask the user to run `npm run dev` in `app/` and to add the server as the README says.

**Changing the editor or the library.** `src/` is the library: no runtime dependencies. `app/` is the editor and its server.

- Before you finish: `npm test` here, and in `app/` `npm test`, `npm run check` and, when something on the page changed, `npm run test:browser`.
- Code of the screens may be someone else's. It runs only in `app/src/engine/worker.ts` (browser) and `app/server/sandbox.worker.ts` (server), never in the page or in Node itself.
- `app/server/*.ts` runs in Node without a build, so it uses only syntax that Node can strip.
- Documents, comments and tests are in English. The text of the interface is in Korean, in short and polite sentences (해요체).
- Commit only the files you changed, by name. Others may be working in the same folder.
