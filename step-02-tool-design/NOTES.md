# Step 02: Designing Good Tools

**Live `/mcp` URL:** https://learn-mcp-step-02.mr-abdullahqureshiz.workers.dev/mcp

## What this server does

The `learn-mcp-step-02` Worker serves four stateless MCP tools at `/mcp`: `list_notes`, `get_note`, `create_note`, and `delete_note`. Notes are stored in the Cloudflare Workers KV namespace bound as `NOTES`, not in Worker memory. The separate `src/bad-tool.ts` file is a design example and is not registered as a production tool.

## Configure KV

The `NOTES` binding uses the `learn-mcp-step-02-notes` namespace. To create a separate namespace:

```powershell
npx wrangler kv namespace create learn-mcp-step-02-notes
```

Copy the returned namespace ID into the `NOTES` binding's `id` field in `wrangler.jsonc`.

## Run locally

From this directory:

```powershell
npm install
npm run dev
```

The local MCP endpoint is `http://localhost:8787/mcp`. Use the MCP Inspector in a second terminal to connect with Streamable HTTP, list the tools, and try creating, listing, retrieving, and deleting a note.

## Verify

```powershell
npm run typecheck
npm test
```

The Workers test pool checks the tool list, input validation, recoverable missing-note errors, CRUD operations, pagination, and create/get across separate MCP requests using the test KV binding. This verifies persistence in the local test setup, not remote KV configuration or cross-region propagation.

## Deploy

Deployment was completed on 2026-12-06 from this directory with:

```powershell
npm run deploy
```

The public endpoint was verified with a read-only `tools/list` request (HTTP 200), which returned all four notes tools. Do not treat the local URL as the public endpoint.

## Client testing

Claude was manually tested: it selected notes tools, but its responses did not expose note titles, IDs, or retrieved content reliably. The text-fallback fix needs redeployment and another Claude check. ChatGPT has not been connected or tested. Save screenshots only after retesting, and crop private account details.


Practice : 1b ,2d, 3A ,4C , 5B ,6B ,7D ,8A ,9C ,10B