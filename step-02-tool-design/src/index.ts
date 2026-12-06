import { env } from "cloudflare:workers";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const NOTE_PREFIX = "note:";

const noteSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(120),
  content: z.string().min(1).max(5000),
  createdAt: z.string().datetime(),
});

type Note = z.infer<typeof noteSchema>;

type NoteRead =
  | { kind: "ok"; note: Note }
  | { kind: "missing" }
  | { kind: "corrupt"; message: string };

function toolError(message: string) {
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
  };
}

function toolResult<T extends Record<string, unknown>>(value: T, summary: string) {
  return {
    content: [{ type: "text" as const, text: summary }],
    structuredContent: value,
  };
}

function parseStoredNote(raw: string, expectedId: string): NoteRead {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return {
        kind: "corrupt",
        message: `Stored note ${expectedId} is unreadable. It was not changed; contact the server owner.`,
      };
    }
    throw error;
  }

  const parsed = noteSchema.safeParse(value);
  if (!parsed.success || parsed.data.id !== expectedId) {
    return {
      kind: "corrupt",
      message: `Stored note ${expectedId} is invalid. It was not changed; contact the server owner.`,
    };
  }

  return { kind: "ok", note: parsed.data };
}

async function readNote(id: string): Promise<NoteRead> {
  const raw = await env.NOTES.get(`${NOTE_PREFIX}${id}`);
  return raw === null ? { kind: "missing" } : parseStoredNote(raw, id);
}

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-02",
    version: "1.0.0",
  });

  server.registerTool(
    "list_notes",
    {
      title: "List notes",
      description:
        "List saved sales notes, optionally continuing from a cursor. Returns a small page and a cursor when more notes remain. Notes are shared in this unauthenticated step and may take a short time to appear across regions.",
      inputSchema: {
        limit: z
          .number({ error: "Limit must be a number." })
          .int({ error: "Limit must be a whole number." })
          .min(1, { error: "Limit must be at least 1." })
          .max(50, { error: "Limit must be 50 or less." })
          .default(20)
          .describe("Maximum notes to return in this page; defaults to 20 and cannot exceed 50."),
        cursor: z
          .string({ error: "Cursor must be a string returned by list_notes." })
          .min(1, {
            error: "Cursor cannot be empty; omit it to start from the first page.",
          })
          .optional()
          .describe("Cursor returned by the previous page. Omit to start from the first page."),
      },
      outputSchema: {
        notes: z.array(noteSchema),
        nextCursor: z.string().nullable(),
        listComplete: z.boolean(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ limit, cursor }) => {
      const page = await env.NOTES.list({
        prefix: NOTE_PREFIX,
        limit,
        ...(cursor ? { cursor } : {}),
      });

      const reads = await Promise.all(
        page.keys.map(async ({ name }) => readNote(name.slice(NOTE_PREFIX.length))),
      );
      const corrupt = reads.find((read) => read.kind === "corrupt");
      if (corrupt?.kind === "corrupt") return toolError(corrupt.message);

      const notes = reads.flatMap((read) => (read.kind === "ok" ? [read.note] : []));
      const nextCursor = page.list_complete ? null : page.cursor;
      const summary =
        nextCursor === null
          ? `Listed ${notes.length} note${notes.length === 1 ? "" : "s"}.`
          : `Listed ${notes.length} note${notes.length === 1 ? "" : "s"}. More notes remain; pass nextCursor to continue.`;
      const noteSummary = notes
        .map((note) => `- ${JSON.stringify(note.title)} (ID: ${note.id})`)
        .join("\n");

      return toolResult(
        { notes, nextCursor, listComplete: page.list_complete },
        noteSummary ? `${summary}\n${noteSummary}` : summary,
      );
    },
  );

  server.registerTool(
    "get_note",
    {
      title: "Get a note",
      description:
        "Get one saved sales note by its exact ID. Use an ID returned by list_notes or create_note; this tool does not search by title.",
      inputSchema: {
        id: z
          .string()
          .uuid({ error: "Provide a valid note UUID from list_notes or create_note." })
          .describe("Exact UUID of the note to retrieve."),
      },
      outputSchema: {
        note: noteSchema,
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ id }) => {
      const result = await readNote(id);
      if (result.kind === "missing") {
        return toolError(`Note ${id} was not found. Use list_notes to find existing note IDs.`);
      }
      if (result.kind === "corrupt") return toolError(result.message);

      return toolResult(
        { note: result.note },
        `Retrieved note ${result.note.id}.\n${JSON.stringify(result.note, null, 2)}`,
      );
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create a note",
      description:
        "Save a sales note with a short title and its details. Returns the new note ID for later retrieval or deletion. Notes are shared in this unauthenticated step.",
      inputSchema: {
        title: z
          .string({ error: "Title must be a string." })
          .trim()
          .min(1, { error: "Title must be 1-120 characters after trimming." })
          .max(120, { error: "Title must be 1-120 characters after trimming." })
          .describe("Short note title, 1–120 characters."),
        content: z
          .string({ error: "Content must be a string." })
          .trim()
          .min(1, { error: "Content must be 1-5,000 characters after trimming." })
          .max(5000, { error: "Content must be 1-5,000 characters after trimming." })
          .describe("Note details, 1–5,000 characters."),
      },
      outputSchema: {
        note: noteSchema,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
      },
    },
    async ({ title, content }) => {
      const note: Note = {
        id: crypto.randomUUID(),
        title,
        content,
        createdAt: new Date().toISOString(),
      };
      await env.NOTES.put(`${NOTE_PREFIX}${note.id}`, JSON.stringify(note));

      return toolResult(
        { note },
        `Created note ${note.id}: ${note.title}.\n${JSON.stringify(note, null, 2)}`,
      );
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete a note",
      description:
        "Permanently delete one saved sales note by its exact UUID. Use list_notes or get_note first to identify the note; deletion cannot be undone.",
      inputSchema: {
        id: z
          .string()
          .uuid({ error: "Provide a valid note UUID from list_notes or create_note." })
          .describe("Exact UUID of the note to delete."),
      },
      outputSchema: {
        id: z.string().uuid(),
        deleted: z.literal(true),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
      },
    },
    async ({ id }) => {
      const result = await readNote(id);
      if (result.kind === "missing") {
        return toolError(
          `Note ${id} was not found. It may already have been deleted; use list_notes to find existing note IDs.`,
        );
      }
      if (result.kind === "corrupt") return toolError(result.message);

      await env.NOTES.delete(`${NOTE_PREFIX}${id}`);
      return toolResult({ id, deleted: true }, `Deleted note ${id}.`);
    },
  );

  return server;
}

const handler = createMcpHandler(createMcpServer, { route: "/mcp" });

export default {
  fetch(request, workerEnv, ctx) {
    return handler(request, workerEnv, ctx);
  },
} satisfies ExportedHandler<Env>;
