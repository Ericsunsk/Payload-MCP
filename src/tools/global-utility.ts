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
    DELETE_TOOL_ANNOTATIONS,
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
    "payload_raw_get",
    {
      description:
        "Call any read-only Payload REST endpoint via GET. Path is relative to API root, e.g. /users/me or /posts.",
      inputSchema: z.object({
        path: z.string().min(1).describe("GET path relative to API root, for example /posts"),
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ path, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", path, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_raw_write",
    {
      description:
        "Call any write Payload REST endpoint with POST/PATCH/PUT. Path is relative to API root and should not include query string.",
      inputSchema: z.object({
        method: z.enum(["POST", "PATCH", "PUT"]),
        path: z.string().min(1).describe("Write path relative to API root, for example /posts"),
        query: queryFieldSchema,
        body: z.unknown().optional().describe("Optional JSON body."),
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

  server.registerTool(
    "payload_raw_delete",
    {
      description:
        "Call any delete Payload REST endpoint via DELETE. Path is relative to API root and should not include query string.",
      inputSchema: z.object({
        path: z.string().min(1).describe("DELETE path relative to API root, for example /posts/123"),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: DELETE_TOOL_ANNOTATIONS,
    },
    async ({ path, query }) => {
      const result = await client.request("DELETE", path, {
        query,
      });
      return toToolResult(result);
    },
  );
}
