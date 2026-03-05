import { z } from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PayloadRequestClient, ToolRegistrarDeps } from "./types.js";

export function registerAccessAndPreferenceTools(server: McpServer, client: PayloadRequestClient, deps: ToolRegistrarDeps): void {
  const {
    queryFieldSchema,
    localeFieldSchema,
    fallbackLocaleFieldSchema,
    preferenceKeyFieldSchema,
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
    "payload_get_access",
    {
      description:
        "Check Payload access permissions via /api/access, /api/{global}/access, or /api/{collection}/access/{id}.",
      inputSchema: z
        .object({
          target: z
            .enum(["root", "global", "document"])
            .optional()
            .describe("Access endpoint target. root=/access, global=/{slug}/access, document=/{slug}/access/{id}."),
          slug: z.string().min(1).optional().describe("Global slug or collection slug, depending on target."),
          id: z.string().min(1).optional().describe("Document id for target=document."),
          query: queryFieldSchema,
          locale: localeFieldSchema,
          fallbackLocale: fallbackLocaleFieldSchema,
        })
        .superRefine((input, ctx) => {
          const target = input.target ?? "root";
          if (target === "root") {
            return;
          }

          if (!input.slug) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `slug is required when target=${target}.`,
              path: ["slug"],
            });
          }

          if (target === "document" && !input.id) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "id is required when target=document.",
              path: ["id"],
            });
          }
        }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ target, slug, id, query, locale, fallbackLocale }) => {
      const resolvedTarget = target ?? "root";
      const accessPath =
        resolvedTarget === "root"
          ? "/access"
          : resolvedTarget === "global"
            ? `/${encodePathSegment(slug ?? "")}/access`
            : `/${encodePathSegment(slug ?? "")}/access/${encodePathSegment(id ?? "")}`;

      const result = await client.request("GET", accessPath, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_get_preference",
    {
      description: "Get a user preference via GET /api/payload-preferences/{key}.",
      inputSchema: z.object({
        key: preferenceKeyFieldSchema,
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ key, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", `/payload-preferences/${encodePathSegment(key)}`, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_set_preference",
    {
      description: "Set a user preference via POST /api/payload-preferences/{key}.",
      inputSchema: z.object({
        key: preferenceKeyFieldSchema,
        data: dataSchema.describe("Preference payload as JSON object."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ key, data, query }) => {
      const result = await client.request("POST", `/payload-preferences/${encodePathSegment(key)}`, {
        body: data,
        query,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_delete_preference",
    {
      description: "Delete a user preference via DELETE /api/payload-preferences/{key}.",
      inputSchema: z.object({
        key: preferenceKeyFieldSchema,
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: DELETE_TOOL_ANNOTATIONS,
    },
    async ({ key, query }) => {
      const result = await client.request("DELETE", `/payload-preferences/${encodePathSegment(key)}`, {
        query,
      });
      return toToolResult(result);
    },
  );

}
