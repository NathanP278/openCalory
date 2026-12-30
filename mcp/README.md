# openCalory MCP server

Lets an AI assistant (Claude Desktop, Claude Code, Cursor, or any MCP client) read and write your tracker.

It talks to your openCalory server's HTTP API, so it works with Turso Cloud or local SQLite, and your existing `SYNC_ACCESS_KEY`, schema validation and `LOCAL_ONLY` settings still apply. It runs on your machine over stdio and opens no ports.

## Setup

```bash
cd mcp
npm ci
```

Claude Desktop (`claude_desktop_config.json`), or the equivalent in your client:

```json
{
  "mcpServers": {
    "opencalory": {
      "command": "node",
      "args": ["/absolute/path/to/openCalory/mcp/server.mjs"],
      "env": {
        "OPENCALORY_URL": "https://your-opencalory.example.com",
        "OPENCALORY_ACCESS_KEY": "your SYNC_ACCESS_KEY"
      }
    }
  }
}
```

| Variable | Default | Description |
| --- | --- | --- |
| `OPENCALORY_URL` | `http://localhost:3000` | Base URL of your openCalory server |
| `OPENCALORY_ACCESS_KEY` | none | Your `SYNC_ACCESS_KEY`, if set. Only sent over HTTPS or to localhost |
| `OPENCALORY_TIMEZONE` | machine timezone | IANA zone used for "today" and the default meal slot |
| `OPENCALORY_READ_ONLY` | `false` | Set to `true` to block all writes |

## Tools

| Tool | What it does |
| --- | --- |
| `get_status` | Connection, storage mode, record counts |
| `get_day` | Entries, totals, targets and remaining macros for a date |
| `get_history` | Daily totals and averages for up to 90 days |
| `search_foods` | Saved foods, recipes and the built-in catalog |
| `log_food` | Log a searched food by portion, or a manual estimate |
| `update_log_entry` / `delete_log_entry` | Fix or remove an entry |
| `get_weight_history` / `log_weight` / `delete_weight` | Weigh-ins |
| `get_goals` / `set_goals` | Calorie and macro targets |

## Things to know

- The app shows MCP changes the next time it syncs (on launch or refocus).
- Data still only on a device (not yet synced) is invisible here.
- If a device has unsynced offline changes, its next merge sends its own copy of each row, so an MCP edit to an existing food entry can be overwritten. New entries and deletes are kept.
- Writes are refused when the server is on ephemeral storage (Vercel without Turso).
- No photo scanning tool: your assistant can read a photo itself and call `log_food` with its estimate.

## Test

Start openCalory against a throwaway database, then:

```bash
OPENCALORY_URL=http://localhost:3000 npm run test:e2e
```

The portion math is checked against the app's own functions by `src/__tests__/mcp-parity.test.ts` in the root `npm test`.
