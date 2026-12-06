# Step 02: Designing Good Tools

**Live `/mcp` URL:** Awaiting deployment.

## What this server does

The `learn-mcp-step-02` Worker serves four stateless MCP tools at `/mcp`: `list_notes`, `get_note`, `create_note`, and `delete_note`. Notes are stored in the Cloudflare Workers KV namespace bound as `NOTES`, not in Worker memory. The separate `src/bad-tool.ts` file is a design example and is not registered as a production tool.

## Configure KV

Before deploying, create a namespace from this directory:

```powershell
npx wrangler kv namespace create NOTES
```

Copy the returned namespace ID into the `NOTES` binding's `id` field in `wrangler.jsonc`, replacing the placeholder. Do not use the placeholder for a remote deployment.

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

Deployment has not been run. After replacing the KV placeholder with a real namespace ID and confirming the Cloudflare account is configured, deploy from this directory with:

```powershell
npm run deploy
```

After deployment is approved and verified, replace “Awaiting deployment” above with the live `/mcp` URL. Do not treat the local URL as the public endpoint.

## Client testing

Claude (claude.ai and Claude Desktop) and ChatGPT have not been connected or tested. Add the verified public `/mcp` URL as a custom connector/server in each client, test that the model selects the intended notes tools, then save privacy-cropped screenshots as `claude.png` and `chatgpt.png`.
