import { z } from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PayloadRequestClient, ToolRegistrarDeps } from "./types.js";

const queryPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const findDocumentsOutputSchema = z.object({
  result: z
    .object({
      docs: z.array(z.unknown()),
      totalDocs: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional(),
      totalPages: z.number().int().nonnegative().optional(),
      page: z.number().int().positive().optional(),
      pagingCounter: z.number().int().positive().optional(),
      hasPrevPage: z.boolean().optional(),
      hasNextPage: z.boolean().optional(),
      prevPage: z.number().int().positive().nullable().optional(),
      nextPage: z.number().int().positive().nullable().optional(),
    })
    .passthrough(),
});

const countDocumentsOutputSchema = z.object({
  result: z
    .object({
      totalDocs: z.number().int().nonnegative(),
    })
    .passthrough(),
});

const autoPaginateOutputSchema = z.object({
  result: z
    .object({
      docs: z.array(z.unknown()),
      aggregatedCount: z.number().int().nonnegative(),
      pagesFetched: z.number().int().nonnegative(),
      startPage: z.number().int().positive(),
      lastFetchedPage: z.number().int().nonnegative(),
      limitPerPage: z.number().int().positive().optional(),
      totalDocsFromApi: z.number().int().nonnegative().optional(),
      totalPagesFromApi: z.number().int().positive().optional(),
      truncated: z.boolean(),
      stopReason: z.string().min(1),
      firstPageResult: z.unknown().optional(),
    })
    .passthrough(),
});

const upsertEntryOutputSchema = z
  .object({
    index: z.number().int().nonnegative(),
    action: z.enum(["created", "updated", "failed"]),
    matchField: z.string().min(1),
    matchValue: queryPrimitiveSchema.optional(),
    id: z.string().optional(),
    error: z.string().optional(),
    status: z.number().int().optional(),
    details: z.unknown().optional(),
    result: z.unknown().optional(),
  })
  .passthrough();

const batchUpsertOutputSchema = z.object({
  result: z
    .object({
      collection: z.string().min(1),
      matchField: z.string().min(1),
      total: z.number().int().nonnegative(),
      processed: z.number().int().nonnegative(),
      created: z.number().int().nonnegative(),
      updated: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
      concurrency: z.number().int().positive(),
      effectiveConcurrency: z.number().int().positive(),
      halted: z.boolean(),
      results: z.array(upsertEntryOutputSchema),
    })
    .passthrough(),
});

const bulkMutationResultSchema = z.object({
  result: z.object({
    collection: z.string().min(1),
    operation: z.enum(["update_by_query", "delete_by_query"]),
    affected: z.number().int().nonnegative(),
    executed: z.boolean(),
    dryRun: z.boolean(),
    requireConfirm: z.boolean(),
    maxAffected: z.number().int().positive().optional(),
    reason: z.string().optional(),
    result: z.unknown().optional(),
  }),
});

type BulkMutationResult = z.infer<typeof bulkMutationResultSchema>["result"];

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
      outputSchema: findDocumentsOutputSchema,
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
      outputSchema: countDocumentsOutputSchema,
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
        dryRun: z.boolean().optional().describe("If true, return affected-doc estimate without executing mutation."),
        maxAffected: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Abort execution when affected docs exceed this value."),
        requireConfirm: z
          .boolean()
          .optional()
          .describe("Set true to execute non-dry-run mutation. If false, this tool returns preview only."),
      }),
      outputSchema: bulkMutationResultSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, data, query, dryRun, maxAffected, requireConfirm }) => {
      const collectionPath = `/${encodePathSegment(collection)}`;
      const guardResult = await guardBulkMutation(client, collectionPath, {
        collection,
        operation: "update_by_query",
        query,
        dryRun: dryRun ?? false,
        maxAffected,
        requireConfirm: requireConfirm ?? false,
      });

      if (!guardResult.executed) {
        return toToolResult(guardResult);
      }

      const mutationResult = await client.request("PATCH", collectionPath, {
        body: data,
        query,
      });
      return toToolResult({
        ...guardResult,
        executed: true,
        result: mutationResult,
      });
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
        dryRun: z.boolean().optional().describe("If true, return affected-doc estimate without executing deletion."),
        maxAffected: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Abort execution when affected docs exceed this value."),
        requireConfirm: z
          .boolean()
          .optional()
          .describe("Set true to execute non-dry-run deletion. If false, this tool returns preview only."),
      }),
      outputSchema: bulkMutationResultSchema,
      annotations: DELETE_TOOL_ANNOTATIONS,
    },
    async ({ collection, query, dryRun, maxAffected, requireConfirm }) => {
      const collectionPath = `/${encodePathSegment(collection)}`;
      const guardResult = await guardBulkMutation(client, collectionPath, {
        collection,
        operation: "delete_by_query",
        query,
        dryRun: dryRun ?? false,
        maxAffected,
        requireConfirm: requireConfirm ?? false,
      });

      if (!guardResult.executed) {
        return toToolResult(guardResult);
      }

      const mutationResult = await client.request("DELETE", collectionPath, { query });
      return toToolResult({
        ...guardResult,
        executed: true,
        result: mutationResult,
      });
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
      outputSchema: autoPaginateOutputSchema,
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
      outputSchema: batchUpsertOutputSchema,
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

interface GuardBulkMutationInput {
  collection: string;
  operation: BulkMutationResult["operation"];
  query: unknown;
  dryRun: boolean;
  maxAffected?: number;
  requireConfirm: boolean;
}

async function guardBulkMutation(
  client: PayloadRequestClient,
  collectionPath: string,
  input: GuardBulkMutationInput,
): Promise<BulkMutationResult> {
  const countResponse = await client.request("GET", `${collectionPath}/count`, { query: input.query });
  const affected = extractTotalDocs(countResponse);

  if (input.maxAffected !== undefined && affected > input.maxAffected) {
    throw new Error(
      `Safety limit exceeded: ${input.operation} would affect ${affected} docs, above maxAffected=${input.maxAffected}.`,
    );
  }

  if (input.dryRun) {
    return {
      collection: input.collection,
      operation: input.operation,
      affected,
      executed: false,
      dryRun: true,
      requireConfirm: input.requireConfirm,
      maxAffected: input.maxAffected,
      reason: "dry_run",
    };
  }

  if (!input.requireConfirm) {
    return {
      collection: input.collection,
      operation: input.operation,
      affected,
      executed: false,
      dryRun: false,
      requireConfirm: false,
      maxAffected: input.maxAffected,
      reason: "confirmation_required",
    };
  }

  if (affected === 0) {
    return {
      collection: input.collection,
      operation: input.operation,
      affected,
      executed: false,
      dryRun: false,
      requireConfirm: true,
      maxAffected: input.maxAffected,
      reason: "no_matching_docs",
    };
  }

  return {
    collection: input.collection,
    operation: input.operation,
    affected,
    executed: true,
    dryRun: false,
    requireConfirm: true,
    maxAffected: input.maxAffected,
  };
}

function extractTotalDocs(response: unknown): number {
  if (typeof response !== "object" || response === null) {
    throw new Error("Unexpected count response format: expected object with totalDocs.");
  }

  const totalDocs = (response as Record<string, unknown>).totalDocs;
  if (typeof totalDocs === "number" && Number.isInteger(totalDocs) && totalDocs >= 0) {
    return totalDocs;
  }
  if (typeof totalDocs === "string" && /^\d+$/.test(totalDocs)) {
    return Number(totalDocs);
  }

  throw new Error("Unexpected count response format: totalDocs must be a non-negative integer.");
}
