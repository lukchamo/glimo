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

When a turn ends with a question for you, the AI can hand it to the glim in its own words: `glimo ask "Shall I commit?"`. The glim then asks it instead of saying it is done. Only that sentence travels, and only because the AI chose to share it; the conversation is never read. Or let the hooks find it: `glimo connect claude --read-questions` reads, on your computer, only the question a turn closes with, and sends that one line if it looks safe (no code, paths, links or secrets).

States: `idle`, `thinking`, `working`, `waiting`, `blocked`, `done`, `tired`, `sleeping`.

Zero dependencies, Node 20+. Self-hosting: set `GLIMO_URL`. Docs and source: <https://github.com/lukchamo/glimo>.

Apache-2.0 © CooWeb
