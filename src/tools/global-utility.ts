import { z } from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PayloadRequestClient, ToolRegistrarDeps } from "./types.js";

export function registerGlobalAndUtilityTools(server: McpServer, client: PayloadRequestClient, deps: ToolRegistrarDeps): void {
  const {
    globalSlugFieldSchema,
    queryFieldSchema,
    localeFieldSchema,
    fallbackLocaleFieldSchema,
    dataSchema,
    toolOutputSchema,
    READ_TOOL_ANNOTATIONS,
    WRITE_TOOL_ANNOTATIONS,
    encodePathSegment,
    mergeLocaleQuery,
    toToolResult,
  } = deps;
  server.registerTool(
    "payload_get_global",
    {
      description: "Read global config/data via GET /api/globals/{slug}.",
      inputSchema: z.object({
        slug: globalSlugFieldSchema,
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ slug, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", `/globals/${encodePathSegment(slug)}`, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_update_global",
    {
      description: "Update global config/data via POST /api/globals/{slug}.",
      inputSchema: z.object({
        slug: globalSlugFieldSchema,
        data: dataSchema.describe("Global payload as JSON object."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ slug, data, query }) => {
      const result = await client.request("POST", `/globals/${encodePathSegment(slug)}`, {
        body: data,
        query,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_raw_request",
    {
      description:
        "Call any Payload REST endpoint relative to API root. Example path: /users/me or /posts. Do not include query string in path; pass query as key/value map.",
      inputSchema: z.object({
        method: z.enum(["GET", "POST", "PATCH", "PUT", "DELETE"]),
        path: z.string().min(1).describe("Path relative to API root, e.g. /posts"),
        query: queryFieldSchema,
        body: z.unknown().optional().describe("Optional JSON body for write methods."),
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ method, path, query, body }) => {
      const result = await client.request(method, path, {
        query,
        body,
      });
      return toToolResult(result);
    },
  );
}
