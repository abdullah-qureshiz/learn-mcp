import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

function createMcpServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "1.0.0",
  });

  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description: "Greet someone by name. The name must not be empty or whitespace-only.",
      inputSchema: {
        name: z
          .string()
          .min(1, "Name must be a non-empty string.")
          .regex(/\S/, "Name must contain a non-whitespace character.")
          .describe("A non-empty name containing at least one non-whitespace character."),
      },
      outputSchema: {
        greeting: z.string(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ name }) => {
      const displayName = name.trim();
      const greeting = `Hello, ${displayName}! Nice to meet you.`;
      return {
        content: [{ type: "text", text: greeting }],
        structuredContent: { greeting },
      };
    },
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description: "Get the current date and time in an IANA timezone, defaulting to UTC.",
      inputSchema: {
        timezone: z
          .string()
          .optional()
          .describe("An IANA timezone, such as Asia/Karachi. Omit to use UTC."),
      },
      outputSchema: {
        timezone: z.string(),
        localTime: z.string(),
        utcTime: z.string(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ timezone }) => {
      const timeZone = timezone ?? "UTC";
      const now = new Date();
      let localTime: string;
      try {
        localTime = new Intl.DateTimeFormat("en-US", {
          timeZone,
          dateStyle: "full",
          timeStyle: "long",
        }).format(now);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Invalid IANA timezone "${timeZone}". Use a valid timezone, such as Asia/Karachi.`,
            },
          ],
        };
      }

      const utcTime = now.toISOString();
      return {
        content: [
          {
            type: "text",
            text: `Current time in ${timeZone}: ${localTime} (UTC: ${utcTime})`,
          },
        ],
        structuredContent: { timezone: timeZone, localTime, utcTime },
      };
    },
  );

  return server;
}

const handler = createMcpHandler(createMcpServer, {
  route: "/mcp",
});

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
