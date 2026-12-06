/// <reference types="@cloudflare/vitest-plugin/types" />

import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

type McpResponse = {
  error?: {
    message: string;
  };
  result?: {
    content?: Array<{
      text: string;
      type: string;
    }>;
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    tools?: Array<{
      annotations?: {
        destructiveHint?: boolean;
        idempotentHint?: boolean;
        readOnlyHint?: boolean;
      };
      inputSchema: {
        properties?: Record<string, { type?: string; minLength?: number; pattern?: string }>;
        required?: string[];
      };
      name: string;
      outputSchema?: {
        properties?: Record<string, { type?: string }>;
        required?: string[];
      };
    }>;
  };
};

const requestMetadata = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": {
    name: "step-01-tests",
    version: "1.0.0",
  },
  "io.modelcontextprotocol/clientCapabilities": {},
};

async function sendMcpRequest(
  method: string,
  params: Record<string, unknown> = {},
  id = 1,
): Promise<{ response: Response; body: McpResponse }> {
  const headers = new Headers({
    accept: "application/json",
    "content-type": "application/json",
    host: "localhost",
    "mcp-protocol-version": "2026-07-28",
    "mcp-method": method,
  });
  if (method === "tools/call" && typeof params.name === "string") {
    headers.set("mcp-name", params.name);
  }

  const response = await exports.default.fetch("http://localhost/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params: {
        ...params,
        _meta: requestMetadata,
      },
    }),
  });

  return {
    response,
    body: (await response.json()) as McpResponse,
  };
}

describe("Step 01 MCP server", () => {
  it("lists greet and get_time with the expected input schemas", async () => {
    const { response, body } = await sendMcpRequest("tools/list");

    expect(response.status).toBe(200);
    const tools = body.result?.tools ?? [];
    expect(tools.map(({ name }) => name).sort()).toEqual(["get_time", "greet"]);

    const greet = tools.find((tool) => tool.name === "greet");
    expect(greet?.inputSchema).toMatchObject({
      required: ["name"],
      properties: {
        name: {
          type: "string",
          minLength: 1,
          pattern: "\\S",
        },
      },
    });
    expect(greet?.outputSchema).toMatchObject({
      properties: { greeting: { type: "string" } },
      required: ["greeting"],
    });
    expect(greet?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });

    const getTime = tools.find((tool) => tool.name === "get_time");
    expect(getTime?.inputSchema.properties?.timezone).toMatchObject({ type: "string" });
    expect(
      getTime?.inputSchema.required ?? [],
    ).not.toContain("timezone");
    expect(getTime?.outputSchema).toMatchObject({
      properties: {
        timezone: { type: "string" },
        localTime: { type: "string" },
        utcTime: { type: "string" },
      },
      required: ["timezone", "localTime", "utcTime"],
    });
    expect(getTime?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  });

  it("returns a friendly greeting", async () => {
    const { response, body } = await sendMcpRequest(
      "tools/call",
      { name: "greet", arguments: { name: "Ada" } },
      2,
    );

    expect(response.status).toBe(200);
    expect(body.result?.content?.[0]?.text).toBe("Hello, Ada! Nice to meet you.");
    expect(body.result?.structuredContent).toEqual({
      greeting: "Hello, Ada! Nice to meet you.",
    });
  });

  it("returns a useful validation error for empty and whitespace-only names", async () => {
    for (const [index, name] of ["", "   "].entries()) {
      const { body } = await sendMcpRequest(
        "tools/call",
        { name: "greet", arguments: { name } },
        5 + index,
      );

      expect(Boolean(body.error) || body.result?.isError).toBe(true);
      const message = body.error?.message ?? body.result?.content?.[0]?.text ?? "";
      expect(message).toContain("Name");
    }
  });

  it("returns the current time in UTC when no timezone is provided", async () => {
    const { response, body } = await sendMcpRequest(
      "tools/call",
      { name: "get_time", arguments: {} },
      3,
    );

    expect(response.status).toBe(200);
    expect(body.result?.content?.[0]?.text).toMatch(
      /^Current time in UTC: .+ \(UTC: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\)$/,
    );
    expect(body.result?.structuredContent).toMatchObject({
      timezone: "UTC",
      localTime: expect.any(String),
      utcTime: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    });
  });

  it("formats the current time in the requested IANA timezone", async () => {
    const { response, body } = await sendMcpRequest(
      "tools/call",
      { name: "get_time", arguments: { timezone: "Asia/Karachi" } },
      4,
    );

    expect(response.status).toBe(200);
    expect(body.result?.content?.[0]?.text).toMatch(
      /^Current time in Asia\/Karachi: .+ \(UTC: \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\)$/,
    );
    expect(body.result?.structuredContent).toMatchObject({
      timezone: "Asia/Karachi",
      localTime: expect.any(String),
      utcTime: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
    });
  });

  it("reports an error for an invalid IANA timezone", async () => {
    const { response, body } = await sendMcpRequest(
      "tools/call",
      { name: "get_time", arguments: { timezone: "Not/A_Timezone" } },
      6,
    );

    expect(response.status).toBe(200);
    expect(Boolean(body.error) || body.result?.isError).toBe(true);
    const message = body.error?.message ?? body.result?.content?.[0]?.text ?? "";
    expect(message).toContain("Invalid IANA timezone");
    expect(message).toContain("Asia/Karachi");
    expect(body.result?.structuredContent).toBeUndefined();
  });

  it("keeps concurrent greeting calls independent", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `person-${index}`);
    const responses = await Promise.all(
      names.map((name, index) =>
        sendMcpRequest(
          "tools/call",
          { name: "greet", arguments: { name } },
          100 + index,
        ),
      ),
    );

    expect(responses).toHaveLength(names.length);
    for (const [index, { response, body }] of responses.entries()) {
      expect(response.status).toBe(200);
      expect(body.result?.content?.[0]?.text).toBe(
        `Hello, ${names[index]}! Nice to meet you.`,
      );
      expect(body.result?.structuredContent).toEqual({
        greeting: `Hello, ${names[index]}! Nice to meet you.`,
      });
    }
  });

  it("does not serve MCP requests outside /mcp", async () => {
    const response = await exports.default.fetch("http://localhost/not-mcp", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        host: "localhost",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });

    expect(response.status).toBe(404);
  });
});
