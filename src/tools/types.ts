import type { z } from "zod/v4";

export type PayloadRequestClient = {
  request(
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
    relativePath: string,
    options?: {
      query?: unknown;
      body?: unknown;
      authToken?: string;
      omitConfiguredAuth?: boolean;
    },
  ): Promise<unknown>;
};

export type ToolAnnotations = {
  readOnlyHint: boolean;
  idempotentHint: boolean;
  destructiveHint: boolean;
  openWorldHint: boolean;
};

export interface ToolRegistrarDeps {
  collectionFieldSchema: z.ZodString;
  authCollectionFieldSchema: z.ZodString;
  globalSlugFieldSchema: z.ZodString;
  queryFieldSchema: z.ZodTypeAny;
  localeFieldSchema: z.ZodOptional<z.ZodString>;
  fallbackLocaleFieldSchema: z.ZodTypeAny;
  documentIdFieldSchema: z.ZodString;
  preferenceKeyFieldSchema: z.ZodString;
  dataSchema: z.ZodRecord<z.ZodString, z.ZodUnknown>;
  querySchema: z.ZodTypeAny;
  toolOutputSchema: z.ZodTypeAny;
  includeConfiguredAuthFieldSchema: z.ZodOptional<z.ZodBoolean>;
  tokenOverrideFieldSchema: z.ZodOptional<z.ZodString>;
  upsertMatchFieldSchema: z.ZodString;
  READ_TOOL_ANNOTATIONS: ToolAnnotations;
  WRITE_TOOL_ANNOTATIONS: ToolAnnotations;
  DELETE_TOOL_ANNOTATIONS: ToolAnnotations;
  DEFAULT_UPSERT_CONCURRENCY: number;
  encodePathSegment(value: string): string;
  mergeLocaleQuery(
    query: unknown,
    locale: string | undefined,
    fallbackLocale: unknown,
  ): unknown;
  toToolResult(result: unknown): {
    content: Array<{ type: "text"; text: string }>;
    structuredContent: { result: unknown };
  };
  fetchAllCollectionDocs(
    client: PayloadRequestClient,
    collection: string,
    query: unknown,
    options: { maxPages?: number; maxDocs?: number },
  ): Promise<unknown>;
  batchUpsertDocuments(
    client: PayloadRequestClient,
    options: {
      collection: string;
      matchField: string;
      items: Array<Record<string, unknown>>;
      writeQuery?: unknown;
      lookupQuery?: unknown;
      continueOnError: boolean;
      concurrency: number;
    },
  ): Promise<unknown>;
}
