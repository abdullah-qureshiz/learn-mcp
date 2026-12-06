/// <reference types="@cloudflare/vitest-plugin/types" />

import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

type McpTool = {
  annotations?: {
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    readOnlyHint?: boolean;
  };
  description?: string;
  inputSchema: {
    properties?: Record<string, { maximum?: number; minimum?: number; type?: string }>;
    required?: string[];
  };
  name: string;
};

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
    tools?: McpTool[];
  };
};

const requestMetadata = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": {
    name: "step-02-tests",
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

function getNoteId(body: McpResponse): string {
  const note = body.result?.structuredContent?.note;
  if (
    typeof note !== "object" ||
    note === null ||
    !("id" in note) ||
    typeof note.id !== "string"
  ) {
    throw new Error("Expected structured note output to include an ID.");
  }
  return note.id;
}

async function clearNotes(): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await env.NOTES.list({
      prefix: "note:",
      limit: 1000,
      ...(cursor ? { cursor } : {}),
    });
    await Promise.all(page.keys.map(({ name }) => env.NOTES.delete(name)));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

describe("Step 02 notes tools", () => {
  beforeEach(clearNotes);

  it("lists four distinct tools with bounded schemas and safe annotations", async () => {
    const { response, body } = await sendMcpRequest("tools/list");
    const tools = body.result?.tools ?? [];

    expect(response.status).toBe(200);
    expect(tools.map(({ name }) => name).sort()).toEqual([
      "create_note",
      "delete_note",
      "get_note",
      "list_notes",
    ]);

    const listNotes = tools.find(({ name }) => name === "list_notes");
    expect(listNotes?.inputSchema.properties?.limit).toMatchObject({
      type: "integer",
      minimum: 1,
      maximum: 50,
    });
    expect(listNotes?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(tools.find(({ name }) => name === "delete_note")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(tools.every(({ description }) => Boolean(description?.trim()))).toBe(true);
  });

  it("creates and retrieves a note with text and structured output", async () => {
    const created = await sendMcpRequest(
      "tools/call",
      { name: "create_note", arguments: { title: "Follow up", content: "Send the price list Friday." } },
      2,
    );

    expect(created.response.status).toBe(200);
    expect(created.body.result?.content?.[0]?.text).toContain("Created note");
    expect(created.body.result?.content?.[0]?.text).toContain("Send the price list Friday.");
    expect(created.body.result?.structuredContent).toMatchObject({
      note: {
        title: "Follow up",
        content: "Send the price list Friday.",
      },
    });

    const id = getNoteId(created.body);
    const retrieved = await sendMcpRequest(
      "tools/call",
      { name: "get_note", arguments: { id } },
      3,
    );

    expect(retrieved.body.result?.structuredContent).toMatchObject({
      note: {
        id,
        title: "Follow up",
      },
    });
    expect(retrieved.body.result?.content?.[0]?.text).toContain("Send the price list Friday.");
  });

  it("keeps concurrent note creations independent", async () => {
    const notes = Array.from({ length: 20 }, (_, index) => ({
      title: `Concurrent ${index}`,
      content: `Details for note ${index}.`,
    }));
    const responses = await Promise.all(
      notes.map((note, index) =>
        sendMcpRequest(
          "tools/call",
          { name: "create_note", arguments: note },
          100 + index,
        ),
      ),
    );

    expect(responses).toHaveLength(notes.length);
    const ids = responses.map(({ body }) => getNoteId(body));
    expect(new Set(ids).size).toBe(notes.length);

    for (const [index, { response, body }] of responses.entries()) {
      expect(response.status).toBe(200);
      expect(body.result?.structuredContent?.note).toMatchObject(notes[index]);
    }
  });

  it("paginates notes using KV cursors", async () => {
    for (const title of ["First", "Second", "Third"]) {
      await sendMcpRequest(
        "tools/call",
        { name: "create_note", arguments: { title, content: `${title} note` } },
        title.length + 10,
      );
    }

    const firstPage = await sendMcpRequest(
      "tools/call",
      { name: "list_notes", arguments: { limit: 2 } },
      20,
    );
    const firstOutput = firstPage.body.result?.structuredContent;
    expect(firstOutput?.listComplete).toBe(false);
    expect(firstOutput?.nextCursor).toEqual(expect.any(String));
    expect(firstOutput?.notes).toEqual(expect.any(Array));
    expect(firstPage.body.result?.content?.[0]?.text).toContain("More notes remain");
    expect(firstPage.body.result?.content?.[0]?.text).toMatch(/First|Second|Third/);
    expect(firstPage.body.result?.content?.[0]?.text).toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i,
    );

    const cursor = firstOutput?.nextCursor;
    if (typeof cursor !== "string") throw new Error("Expected a continuation cursor.");

    const secondPage = await sendMcpRequest(
      "tools/call",
      { name: "list_notes", arguments: { limit: 2, cursor } },
      21,
    );
    expect(secondPage.body.result?.structuredContent?.listComplete).toBe(true);
  });

  it("returns recoverable errors for missing notes and invalid input", async () => {
    const missing = await sendMcpRequest(
      "tools/call",
      { name: "get_note", arguments: { id: "00000000-0000-4000-8000-000000000001" } },
      30,
    );
    expect(missing.body.result?.isError).toBe(true);
    expect(missing.body.result?.content?.[0]?.text).toContain("Use list_notes");

    const invalid = await sendMcpRequest(
      "tools/call",
      { name: "create_note", arguments: { title: " ", content: "Details" } },
      31,
    );
    const invalidMessage =
      invalid.body.error?.message ?? invalid.body.result?.content?.[0]?.text;
    expect(invalidMessage).toContain("Title must be 1-120 characters after trimming.");

    const invalidId = await sendMcpRequest(
      "tools/call",
      { name: "get_note", arguments: { id: "not-a-uuid" } },
      32,
    );
    const invalidIdMessage =
      invalidId.body.error?.message ?? invalidId.body.result?.content?.[0]?.text;
    expect(invalidIdMessage).toContain("valid note UUID from list_notes or create_note");

    const emptyCursor = await sendMcpRequest(
      "tools/call",
      { name: "list_notes", arguments: { cursor: "" } },
      33,
    );
    const emptyCursorMessage =
      emptyCursor.body.error?.message ?? emptyCursor.body.result?.content?.[0]?.text;
    expect(emptyCursorMessage).toContain(
      "Cursor cannot be empty; omit it to start from the first page.",
    );
  });

  it("deletes a note and reports an error for a second deletion", async () => {
    const created = await sendMcpRequest(
      "tools/call",
      { name: "create_note", arguments: { title: "Delete me", content: "Temporary note." } },
      40,
    );
    const id = getNoteId(created.body);

    const deleted = await sendMcpRequest(
      "tools/call",
      { name: "delete_note", arguments: { id } },
      41,
    );
    expect(deleted.body.result?.structuredContent).toMatchObject({ id, deleted: true });

    const repeated = await sendMcpRequest(
      "tools/call",
      { name: "delete_note", arguments: { id } },
      42,
    );
    expect(repeated.body.result?.isError).toBe(true);
    expect(repeated.body.result?.content?.[0]?.text).toContain("may already have been deleted");
    expect(repeated.body.result?.content?.[0]?.text).toContain("use list_notes");
  });

  it("serves MCP requests only at /mcp", async () => {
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
