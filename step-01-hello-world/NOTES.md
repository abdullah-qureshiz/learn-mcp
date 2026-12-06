# Step 01: Hello World

**Live `/mcp` URL:** https://learn-mcp-step-01.mr-abdullahqureshiz.workers.dev/mcp

The `learn-mcp-step-01` Worker serves a stateless Streamable HTTP MCP server at `/mcp` with `greet` and `get_time`.

## Run locally

From this directory:

```powershell
npm install
npm run dev
```

Local MCP endpoint: `http://localhost:8787/mcp`.

To inspect locally, run the Inspector in another terminal:

```powershell
npx @modelcontextprotocol/inspector
```

Select Streamable HTTP and connect to the local endpoint.

## Test

```powershell
npm run typecheck
npm test
```

Tests use the Cloudflare Workers test pool and include a 20-call concurrent `greet` check.

## Deploy

Deployment succeeded on 2026-12-06. Wrangler reported the Worker base URL as `https://learn-mcp-step-01.mr-abdullahqureshiz.workers.dev`. A read-only MCP `tools/list` request to `/mcp` succeeded and returned `greet` and `get_time`.

```powershell
npm run deploy
```

Do not treat the local URL as the public endpoint.

## Client testing

Claude and ChatGPT connector tests and screenshots have not been verified.

