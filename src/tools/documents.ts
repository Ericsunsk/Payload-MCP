import { z } from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PayloadRequestClient, ToolRegistrarDeps } from "./types.js";

export function registerDocumentCrudTools(server: McpServer, client: PayloadRequestClient, deps: ToolRegistrarDeps): void {
  const {
    collectionFieldSchema,
    queryFieldSchema,
    localeFieldSchema,
    fallbackLocaleFieldSchema,
    documentIdFieldSchema,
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
    "payload_find_documents",
    {
      description:
        "Find documents in a Payload collection via GET /api/{collection}. Pass filter/sort/pagination with query keys such as where[title][equals], limit, page, sort, depth.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ collection, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", `/${encodePathSegment(collection)}`, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_get_document",
    {
      description: "Get one document from a collection via GET /api/{collection}/{id}.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        id: documentIdFieldSchema,
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ collection, id, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", `/${encodePathSegment(collection)}/${encodePathSegment(id)}`, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_create_document",
    {
      description: "Create a document in a Payload collection via POST /api/{collection}.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        data: dataSchema.describe("Document payload as JSON object."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, data, query }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}`, {
        body: data,
        query,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_update_document",
    {
      description: "Update a document via PATCH /api/{collection}/{id}.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        id: documentIdFieldSchema,
        data: dataSchema.describe("Partial document payload as JSON object."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, id, data, query }) => {
      const result = await client.request("PATCH", `/${encodePathSegment(collection)}/${encodePathSegment(id)}`, {
        body: data,
        query,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_delete_document",
    {
      description: "Delete a document via DELETE /api/{collection}/{id}.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        id: documentIdFieldSchema,
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: DELETE_TOOL_ANNOTATIONS,
    },
    async ({ collection, id, query }) => {
      const result = await client.request("DELETE", `/${encodePathSegment(collection)}/${encodePathSegment(id)}`, { query });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_count_documents",
    {
      description: "Count collection documents via GET /api/{collection}/count.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ collection, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", `/${encodePathSegment(collection)}/count`, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_update_documents_by_query",
    {
      description:
        "Update documents matching query filters via PATCH /api/{collection}. Use where[...] query filters to target subsets.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        data: dataSchema.describe("Partial document payload as JSON object."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, data, query }) => {
      const result = await client.request("PATCH", `/${encodePathSegment(collection)}`, {
        body: data,
        query,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_delete_documents_by_query",
    {
      description:
        "Delete documents matching query filters via DELETE /api/{collection}. Use where[...] query filters to constrain deletes.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: DELETE_TOOL_ANNOTATIONS,
    },
    async ({ collection, query }) => {
      const result = await client.request("DELETE", `/${encodePathSegment(collection)}`, { query });
      return toToolResult(result);
    },
  );

}

export function registerDocumentWorkflowTools(server: McpServer, client: PayloadRequestClient, deps: ToolRegistrarDeps): void {
  const {
    collectionFieldSchema,
    localeFieldSchema,
    fallbackLocaleFieldSchema,
    dataSchema,
    querySchema,
    toolOutputSchema,
    upsertMatchFieldSchema,
    READ_TOOL_ANNOTATIONS,
    WRITE_TOOL_ANNOTATIONS,
    DEFAULT_UPSERT_CONCURRENCY,
    mergeLocaleQuery,
    toToolResult,
    fetchAllCollectionDocs,
    batchUpsertDocuments,
  } = deps;
  server.registerTool(
    "payload_find_documents_auto_paginate",
    {
      description:
        "Find collection documents with automatic pagination aggregation. Repeatedly calls GET /api/{collection} and merges docs until all pages are fetched or limits are hit.",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        query: querySchema.describe("Optional base query parameters. page/limit are supported."),
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
        maxPages: z
          .number()
          .int()
          .positive()
          .max(500)
          .optional()
          .describe("Safety cap for number of pages to fetch. Default: 100."),
        maxDocs: z
          .number()
          .int()
          .positive()
          .max(50_000)
          .optional()
          .describe("Optional cap for total docs to aggregate."),
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ collection, query, locale, fallbackLocale, maxPages, maxDocs }) => {
      const result = await fetchAllCollectionDocs(client, collection, mergeLocaleQuery(query, locale, fallbackLocale), {
        maxPages,
        maxDocs,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_batch_upsert_documents",
    {
      description:
        "Batch upsert documents in a collection. Finds existing doc by matchField, then updates (PATCH) or creates (POST).",
      inputSchema: z.object({
        collection: collectionFieldSchema,
        matchField: upsertMatchFieldSchema.optional().describe("Unique field for matching existing docs. Default: id"),
        items: z.array(dataSchema).min(1).max(200).describe("Array of document payload objects to upsert."),
        query: querySchema.describe("Optional query parameters for create/update requests."),
        lookupQuery: querySchema.describe("Optional query parameters for lookup requests."),
        continueOnError: z.boolean().optional().describe("If true, continue processing remaining items after errors. Default true."),
        concurrency: z
          .number()
          .int()
          .positive()
          .max(20)
          .optional()
          .describe("Parallel upsert workers (1-20). Default: 5."),
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, matchField, items, query, lookupQuery, continueOnError, concurrency }) => {
      const result = await batchUpsertDocuments(client, {
        collection,
        matchField: matchField ?? "id",
        items,
        writeQuery: query,
        lookupQuery,
        continueOnError: continueOnError ?? true,
        concurrency: concurrency ?? DEFAULT_UPSERT_CONCURRENCY,
      });
      return toToolResult(result);
    },
  );

}
