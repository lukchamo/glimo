# glimo

Your agents, at a glance. Show any AI agent as a living avatar (a glim) whose expression is its real status.

```bash
npx glimo@latest init
```

That creates a vitrina, saves its address and key in `.glimo/config.json` (ignored by git) and opens it.

```bash
npx glimo status sales waiting "Wants to send 12 emails" --action approve:"Approve sending":sensitive
npx glimo wait sales          # prints the person's decision as JSON
npx glimo demo                # a sample team, alive
npx glimo mcp                 # stdio MCP server for clients without HTTP transport
npx glimo connect claude      # show Claude Code on the vitrina while you work
```

## Claude Code, live and without tokens

`glimo connect claude` adds hooks to `.claude/settings.local.json` (personal, not committed). Claude Code then tells the vitrina each moment of its work: thinking, reading, editing, running a command, searching the web, waiting for you, done. The model spends no tokens on it, and only the moment and the kind of tool travel: never your prompt, files, commands or answers. Undo it with `glimo connect claude --remove`.

States: `idle`, `thinking`, `working`, `waiting`, `blocked`, `done`, `tired`, `sleeping`.

Zero dependencies, Node 20+. Self-hosting: set `GLIMO_URL`. Docs and source: <https://github.com/lukchamo/glimo>.

Apache-2.0 © CooWeb
