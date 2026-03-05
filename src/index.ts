import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod/v4";
import { registerDocumentCrudTools, registerDocumentWorkflowTools } from "./tools/documents.js";
import { registerAccessAndPreferenceTools } from "./tools/access-preferences.js";
import { registerAuthTools } from "./tools/auth.js";
import { registerGlobalAndUtilityTools } from "./tools/global-utility.js";
import type { ToolRegistrarDeps } from "./tools/types.js";

const SERVER_NAME = "payload-mcp";
const SERVER_VERSION = "0.5.1";
const DEFAULT_UPSERT_CONCURRENCY = 5;
const DEFAULT_GET_METHOD_OVERRIDE_THRESHOLD = 1800;

const DESCRIPTION_OPTIONAL_QUERY = "Optional query parameters as key/value map.";
const DESCRIPTION_COLLECTION_SLUG = "Collection slug, for example: posts";
const DESCRIPTION_AUTH_COLLECTION_SLUG = "Auth collection slug, for example: users";
const DESCRIPTION_GLOBAL_SLUG = "Global slug";
const DESCRIPTION_OPTIONAL_LOCALE = "Optional locale, for example en.";
const DESCRIPTION_OPTIONAL_FALLBACK_LOCALE = "Optional fallback locale (for example en, false, or none).";
const DESCRIPTION_OPTIONAL_TOKEN_OVERRIDE = "Optional JWT token override for this request.";
const DESCRIPTION_INCLUDE_CONFIGURED_AUTH = "If true, include PAYLOAD_API_TOKEN auth header. Default false.";
const DESCRIPTION_DOCUMENT_ID = "Document ID";
const DESCRIPTION_PREFERENCE_KEY = "Preference key";

const queryPrimitiveValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
type QueryPrimitiveValue = z.infer<typeof queryPrimitiveValueSchema>;
type QueryInputValue = QueryPrimitiveValue | QueryInputValue[] | { [key: string]: QueryInputValue };
const queryValueSchema: z.ZodType<QueryInputValue> = z.lazy(() =>
  z.union([queryPrimitiveValueSchema, z.array(queryValueSchema), z.record(z.string(), queryValueSchema)]),
);
const querySchema = z.record(z.string(), queryValueSchema).optional();
const dataSchema = z.record(z.string(), z.unknown());
const toolOutputSchema = z.object({ result: z.unknown() });
const localeSchema = z.string().min(1).optional();
const fallbackLocaleSchema = z.union([z.string().min(1), z.boolean(), z.null()]).optional();
const upsertMatchFieldSchema = z
  .string()
  .min(1)
  .regex(/^[A-Za-z0-9_.-]+$/, "matchField only supports letters, numbers, _, -, and .");

type QueryMap = NonNullable<z.infer<typeof querySchema>>;
type FallbackLocaleInput = z.infer<typeof fallbackLocaleSchema>;
type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

const collectionFieldSchema = z.string().min(1).describe(DESCRIPTION_COLLECTION_SLUG);
const authCollectionFieldSchema = z.string().min(1).describe(DESCRIPTION_AUTH_COLLECTION_SLUG);
const globalSlugFieldSchema = z.string().min(1).describe(DESCRIPTION_GLOBAL_SLUG);
const queryFieldSchema = querySchema.describe(DESCRIPTION_OPTIONAL_QUERY);
const localeFieldSchema = localeSchema.describe(DESCRIPTION_OPTIONAL_LOCALE);
const fallbackLocaleFieldSchema = fallbackLocaleSchema.describe(DESCRIPTION_OPTIONAL_FALLBACK_LOCALE);
const tokenOverrideFieldSchema = z.string().min(1).optional().describe(DESCRIPTION_OPTIONAL_TOKEN_OVERRIDE);
const documentIdFieldSchema = z.string().min(1).describe(DESCRIPTION_DOCUMENT_ID);
const preferenceKeyFieldSchema = z.string().min(1).describe(DESCRIPTION_PREFERENCE_KEY);
const includeConfiguredAuthFieldSchema = z
  .boolean()
  .optional()
  .describe(DESCRIPTION_INCLUDE_CONFIGURED_AUTH);

const READ_TOOL_ANNOTATIONS = {
  readOnlyHint: true,
  idempotentHint: true,
  destructiveHint: false,
  openWorldHint: true,
} as const;

const WRITE_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  idempotentHint: false,
  destructiveHint: false,
  openWorldHint: true,
} as const;

const DELETE_TOOL_ANNOTATIONS = {
  readOnlyHint: false,
  idempotentHint: false,
  destructiveHint: true,
  openWorldHint: true,
} as const;

interface PayloadConfig {
  baseUrl: string;
  apiBasePath: string;
  token?: string;
  authHeader: string;
  authScheme: string;
  timeoutMs: number;
  getMethodOverrideThreshold: number;
}

interface RequestOptions {
  query?: QueryMap;
  body?: unknown;
  authToken?: string;
  omitConfiguredAuth?: boolean;
}

class PayloadApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details: unknown,
  ) {
    super(message);
    this.name = "PayloadApiError";
  }
}

class PayloadClient {
  private readonly baseUrl: URL;
  private readonly apiBasePath: string;
  private readonly token?: string;
  private readonly authHeader: string;
  private readonly authScheme: string;
  private readonly timeoutMs: number;
  private readonly getMethodOverrideThreshold: number;

  constructor(config: PayloadConfig) {
    this.baseUrl = ensureUrl(config.baseUrl);
    this.apiBasePath = normalizeApiBasePath(config.apiBasePath);
    this.token = config.token;
    this.authHeader = config.authHeader;
    this.authScheme = config.authScheme;
    this.timeoutMs = config.timeoutMs;
    this.getMethodOverrideThreshold = config.getMethodOverrideThreshold;
  }

  async request(method: HttpMethod, relativePath: string, options?: RequestOptions): Promise<unknown> {
    const apiPath = this.normalizeRelativeApiPath(relativePath);
    const url = new URL(`${this.apiBasePath}${apiPath}`, this.baseUrl);

    if (options?.query) {
      appendQueryParams(url.searchParams, options.query);
    }

    const headers = new Headers({ Accept: "application/json" });
    const tokenFromOptions = options?.authToken;
    const selectedToken = tokenFromOptions ?? (options?.omitConfiguredAuth ? undefined : this.token);
    const normalizedToken = selectedToken?.trim();
    if (normalizedToken) {
      const tokenValue = this.authScheme ? `${this.authScheme} ${normalizedToken}` : normalizedToken;
      headers.set(this.authHeader, tokenValue);
    }

    let body: string | undefined;
    if (options?.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(options.body);
    }

    let fetchMethod: HttpMethod = method;
    const queryString = url.searchParams.toString();
    if (
      method === "GET" &&
      options?.body === undefined &&
      this.getMethodOverrideThreshold > 0 &&
      queryString.length > this.getMethodOverrideThreshold
    ) {
      // Payload supports X-Payload-HTTP-Method-Override for long GET filters.
      fetchMethod = "POST";
      headers.set("X-Payload-HTTP-Method-Override", "GET");
      headers.set("Content-Type", "application/x-www-form-urlencoded");
      body = queryString;
      url.search = "";
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        method: fetchMethod,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new Error(`Payload request timed out after ${this.timeoutMs}ms: ${method} ${url.pathname}`);
      }
      throw new Error(`Payload request failed: ${method} ${url.pathname}. ${getErrorMessage(error)}`);
    } finally {
      clearTimeout(timeoutId);
    }

    const textBody = await response.text();
    const parsedBody = parsePayloadResponse(textBody);

    if (!response.ok) {
      throw new PayloadApiError(buildApiErrorMessage(method, url, response.status, response.statusText, parsedBody), response.status, parsedBody);
    }

    return parsedBody;
  }

  private normalizeRelativeApiPath(path: string): string {
    const trimmed = path.trim();
    if (!trimmed) {
      throw new Error("Path cannot be empty.");
    }
    if (trimmed.includes("?")) {
      throw new Error("Path should not include query string. Use the query field instead.");
    }
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      throw new Error("Path must be relative to Payload API root, not a full URL.");
    }

    let result = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    if (result === this.apiBasePath) {
      return "/";
    }
    if (result.startsWith(`${this.apiBasePath}/`)) {
      result = result.slice(this.apiBasePath.length);
    }

    return result.replace(/\/{2,}/g, "/");
  }
}

function createServer(client: PayloadClient): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerDocumentCrudTools(server, client, toolRegistrarDeps);
  registerAccessAndPreferenceTools(server, client, toolRegistrarDeps);
  registerAuthTools(server, client, toolRegistrarDeps);
  registerDocumentWorkflowTools(server, client, toolRegistrarDeps);
  registerGlobalAndUtilityTools(server, client, toolRegistrarDeps);

  return server;
}

const toolRegistrarDeps: ToolRegistrarDeps = {
  collectionFieldSchema,
  authCollectionFieldSchema,
  globalSlugFieldSchema,
  queryFieldSchema,
  localeFieldSchema,
  fallbackLocaleFieldSchema,
  documentIdFieldSchema,
  preferenceKeyFieldSchema,
  dataSchema,
  querySchema,
  toolOutputSchema,
  includeConfiguredAuthFieldSchema,
  tokenOverrideFieldSchema,
  upsertMatchFieldSchema,
  READ_TOOL_ANNOTATIONS,
  WRITE_TOOL_ANNOTATIONS,
  DELETE_TOOL_ANNOTATIONS,
  DEFAULT_UPSERT_CONCURRENCY,
  encodePathSegment,
  mergeLocaleQuery,
  toToolResult,
  fetchAllCollectionDocs,
  batchUpsertDocuments,
};

function appendQueryParams(params: URLSearchParams, query: QueryMap): void {
  for (const [key, value] of Object.entries(query)) {
    appendQueryValue(params, key, value);
  }
}

function mergeLocaleQuery(
  query: QueryMap | undefined,
  locale: string | undefined,
  fallbackLocale: FallbackLocaleInput,
): QueryMap | undefined {
  const merged: QueryMap = query ? { ...query } : {};

  if (locale) {
    merged.locale = locale;
  }
  if (fallbackLocale !== undefined) {
    merged["fallback-locale"] = fallbackLocale;
  }

  return Object.keys(merged).length > 0 ? merged : undefined;
}

function appendQueryValue(params: URLSearchParams, key: string, value: QueryInputValue): void {
  if (value === null) {
    return;
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    params.append(key, String(value));
    return;
  }

  if (Array.isArray(value)) {
    for (const [index, entry] of value.entries()) {
      appendQueryValue(params, `${key}[${index}]`, entry);
    }
    return;
  }

  for (const [nestedKey, nestedValue] of Object.entries(value)) {
    appendQueryValue(params, `${key}[${nestedKey}]`, nestedValue);
  }
}

interface ParsedCollectionPage {
  docs: unknown[];
  totalDocs?: number;
  totalPages?: number;
  page?: number;
  limit?: number;
  hasNextPage?: boolean;
  nextPage?: number | null;
}

interface BatchUpsertOptions {
  collection: string;
  matchField: string;
  items: Array<Record<string, unknown>>;
  writeQuery?: QueryMap;
  lookupQuery?: QueryMap;
  continueOnError: boolean;
  concurrency: number;
}

type UpsertAction = "created" | "updated" | "failed";

interface UpsertAttempt {
  action: UpsertAction;
  entry: Record<string, unknown>;
}

interface ExistingDocumentMatch {
  id: string;
  document: unknown;
}

async function fetchAllCollectionDocs(
  client: PayloadClient,
  collection: string,
  query: QueryMap | undefined,
  options: { maxPages?: number; maxDocs?: number },
): Promise<unknown> {
  const baseQuery = cloneQuery(query);
  const startPage = toPositiveInteger(baseQuery?.page) ?? 1;
  const maxPages = options.maxPages ?? 100;
  const maxDocs = options.maxDocs ?? Number.POSITIVE_INFINITY;

  const docs: unknown[] = [];
  let currentPage = startPage;
  let lastFetchedPage = startPage - 1;
  let pagesFetched = 0;
  let stopReason = "max_pages_reached";
  let totalDocsFromApi: number | undefined;
  let totalPagesFromApi: number | undefined;
  let limitFromApi: number | undefined;

  while (pagesFetched < maxPages) {
    const pageQuery: QueryMap = {
      ...(baseQuery ?? {}),
      page: currentPage,
    };

    const rawPage = await client.request("GET", `/${encodePathSegment(collection)}`, { query: pageQuery });
    const page = parseCollectionPage(rawPage);

    if (!page) {
      if (pagesFetched === 0) {
        return {
          docs: [],
          aggregatedCount: 0,
          pagesFetched: 0,
          startPage,
          lastFetchedPage,
          truncated: false,
          stopReason: "non_paginated_response",
          firstPageResult: rawPage,
        };
      }

      stopReason = "non_paginated_response";
      break;
    }

    pagesFetched += 1;
    lastFetchedPage = currentPage;

    if (totalDocsFromApi === undefined) {
      totalDocsFromApi = page.totalDocs;
    }
    if (totalPagesFromApi === undefined) {
      totalPagesFromApi = page.totalPages;
    }
    if (limitFromApi === undefined) {
      limitFromApi = page.limit;
    }

    docs.push(...page.docs);

    if (docs.length >= maxDocs) {
      if (Number.isFinite(maxDocs)) {
        docs.length = maxDocs;
      }
      stopReason = "max_docs_reached";
      break;
    }

    const reachedByTotalPages = page.totalPages !== undefined && currentPage >= page.totalPages;
    if (reachedByTotalPages || page.hasNextPage === false) {
      stopReason = "end_of_pages";
      break;
    }

    if (page.docs.length === 0) {
      stopReason = "empty_page";
      break;
    }

    const nextPage = page.nextPage ?? currentPage + 1;
    if (!Number.isInteger(nextPage) || nextPage <= currentPage) {
      stopReason = "invalid_next_page";
      break;
    }

    currentPage = nextPage;
  }

  const truncated = stopReason === "max_pages_reached" || stopReason === "max_docs_reached";

  return {
    docs,
    aggregatedCount: docs.length,
    pagesFetched,
    startPage,
    lastFetchedPage,
    limitPerPage: limitFromApi,
    totalDocsFromApi,
    totalPagesFromApi,
    truncated,
    stopReason,
  };
}

async function batchUpsertDocuments(client: PayloadClient, options: BatchUpsertOptions): Promise<unknown> {
  const collectionPath = `/${encodePathSegment(options.collection)}`;
  const requestedConcurrency = Math.min(20, Math.max(1, Math.trunc(options.concurrency)));
  const effectiveConcurrency = options.continueOnError ? requestedConcurrency : 1;

  const results: Array<Record<string, unknown>> = [];
  let created = 0;
  let updated = 0;
  let failed = 0;

  const applyAttempt = (attempt: UpsertAttempt) => {
    results.push(attempt.entry);
    if (attempt.action === "created") {
      created += 1;
      return;
    }
    if (attempt.action === "updated") {
      updated += 1;
      return;
    }
    failed += 1;
  };

  if (effectiveConcurrency === 1) {
    for (const [index, item] of options.items.entries()) {
      const attempt = await upsertSingleDocument(client, {
        index,
        item,
        collection: options.collection,
        collectionPath,
        matchField: options.matchField,
        lookupQuery: options.lookupQuery,
        writeQuery: options.writeQuery,
      });
      applyAttempt(attempt);

      if (!options.continueOnError && attempt.action === "failed") {
        break;
      }
    }
  } else {
    const orderedResults: Array<Record<string, unknown> | undefined> = new Array(options.items.length);
    let nextIndex = 0;

    const workerCount = Math.min(effectiveConcurrency, options.items.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= options.items.length) {
          return;
        }

        const attempt = await upsertSingleDocument(client, {
          index,
          item: options.items[index],
          collection: options.collection,
          collectionPath,
          matchField: options.matchField,
          lookupQuery: options.lookupQuery,
          writeQuery: options.writeQuery,
        });

        orderedResults[index] = attempt.entry;
        if (attempt.action === "created") {
          created += 1;
        } else if (attempt.action === "updated") {
          updated += 1;
        } else {
          failed += 1;
        }
      }
    });

    await Promise.all(workers);

    for (const entry of orderedResults) {
      if (entry) {
        results.push(entry);
      }
    }
  }

  return {
    collection: options.collection,
    matchField: options.matchField,
    total: options.items.length,
    processed: results.length,
    created,
    updated,
    failed,
    concurrency: requestedConcurrency,
    effectiveConcurrency,
    halted: !options.continueOnError && results.length < options.items.length,
    results,
  };
}

interface UpsertSingleDocumentInput {
  index: number;
  item: Record<string, unknown>;
  collection: string;
  collectionPath: string;
  matchField: string;
  lookupQuery?: QueryMap;
  writeQuery?: QueryMap;
}

async function upsertSingleDocument(client: PayloadClient, input: UpsertSingleDocumentInput): Promise<UpsertAttempt> {
  const matchValue = input.item[input.matchField];

  if (!isQueryPrimitiveValue(matchValue) || (typeof matchValue === "string" && !matchValue.trim())) {
    return {
      action: "failed",
      entry: {
        index: input.index,
        action: "failed",
        matchField: input.matchField,
        error: `Missing or invalid match value at field "${input.matchField}".`,
      },
    };
  }

  try {
    const existing = await findExistingDocumentForUpsert(
      client,
      input.collection,
      input.matchField,
      matchValue,
      input.lookupQuery,
    );

    if (existing) {
      const updatedDocument = await client.request("PATCH", `${input.collectionPath}/${encodePathSegment(existing.id)}`, {
        body: input.item,
        query: input.writeQuery,
      });

      return {
        action: "updated",
        entry: {
          index: input.index,
          action: "updated",
          matchField: input.matchField,
          matchValue,
          id: existing.id,
          result: updatedDocument,
        },
      };
    }

    const createdDocument = await client.request("POST", input.collectionPath, {
      body: input.item,
      query: input.writeQuery,
    });

    return {
      action: "created",
      entry: {
        index: input.index,
        action: "created",
        matchField: input.matchField,
        matchValue,
        id: extractDocumentId(createdDocument),
        result: createdDocument,
      },
    };
  } catch (error) {
    const failureResult: Record<string, unknown> = {
      index: input.index,
      action: "failed",
      matchField: input.matchField,
      matchValue,
      error: getErrorMessage(error),
    };

    if (error instanceof PayloadApiError) {
      failureResult.status = error.status;
      failureResult.details = error.details;
    }

    return {
      action: "failed",
      entry: failureResult,
    };
  }
}

async function findExistingDocumentForUpsert(
  client: PayloadClient,
  collection: string,
  matchField: string,
  matchValue: QueryPrimitiveValue,
  lookupQuery: QueryMap | undefined,
): Promise<ExistingDocumentMatch | null> {
  const collectionPath = `/${encodePathSegment(collection)}`;

  if (matchField === "id") {
    try {
      const document = await client.request("GET", `${collectionPath}/${encodePathSegment(String(matchValue))}`, {
        query: lookupQuery,
      });
      const id = extractDocumentId(document) ?? String(matchValue);
      return { id, document };
    } catch (error) {
      if (error instanceof PayloadApiError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }

  const query: QueryMap = {
    ...(lookupQuery ?? {}),
    limit: 1,
    page: 1,
    [`where[${matchField}][equals]`]: matchValue,
  };

  const lookupResult = await client.request("GET", collectionPath, { query });
  const page = parseCollectionPage(lookupResult);

  if (!page || page.docs.length === 0) {
    return null;
  }

  const matchedDocument = page.docs[0];
  const id = extractDocumentId(matchedDocument);
  if (!id) {
    throw new Error(`Found matching document for "${matchField}" but could not read document id.`);
  }

  return { id, document: matchedDocument };
}

function parseCollectionPage(value: unknown): ParsedCollectionPage | null {
  if (!isRecord(value) || !Array.isArray(value.docs)) {
    return null;
  }

  let nextPage: number | null | undefined;
  if (value.nextPage === null) {
    nextPage = null;
  } else {
    nextPage = toPositiveInteger(value.nextPage);
  }

  return {
    docs: value.docs,
    totalDocs: toNonNegativeInteger(value.totalDocs),
    totalPages: toPositiveInteger(value.totalPages),
    page: toPositiveInteger(value.page),
    limit: toPositiveInteger(value.limit),
    hasNextPage: typeof value.hasNextPage === "boolean" ? value.hasNextPage : undefined,
    nextPage,
  };
}

function extractDocumentId(document: unknown): string | null {
  if (!isRecord(document)) {
    return null;
  }

  const id = document.id;
  if (typeof id === "string" && id.trim()) {
    return id;
  }
  if (typeof id === "number" && Number.isFinite(id)) {
    return String(id);
  }

  return null;
}

function cloneQuery(query: QueryMap | undefined): QueryMap | undefined {
  if (!query) {
    return undefined;
  }
  return { ...query };
}

function toPositiveInteger(value: unknown): number | undefined {
  const integer = toInteger(value);
  if (integer === undefined || integer <= 0) {
    return undefined;
  }
  return integer;
}

function toNonNegativeInteger(value: unknown): number | undefined {
  const integer = toInteger(value);
  if (integer === undefined || integer < 0) {
    return undefined;
  }
  return integer;
}

function toInteger(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : undefined;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || !/^-?\d+$/.test(trimmed)) {
      return undefined;
    }
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) ? parsed : undefined;
  }

  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isQueryPrimitiveValue(value: unknown): value is QueryPrimitiveValue {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function toToolResult(result: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
    structuredContent: { result },
  };
}

function encodePathSegment(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("Path segment cannot be empty.");
  }
  return encodeURIComponent(trimmed);
}

function ensureUrl(value: string): URL {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("PAYLOAD_BASE_URL cannot be empty.");
  }

  let url: URL;
  try {
    url = new URL(trimmed.endsWith("/") ? trimmed : `${trimmed}/`);
  } catch {
    throw new Error("PAYLOAD_BASE_URL is invalid. Use a full URL like https://cms.example.com");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("PAYLOAD_BASE_URL must use http:// or https://");
  }

  return url;
}

function normalizeApiBasePath(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "/api";
  }

  let normalized = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  normalized = normalized.replace(/\/+$/g, "");

  return normalized || "/api";
}

function parsePayloadResponse(body: string): unknown {
  if (!body) {
    return null;
  }

  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

function buildApiErrorMessage(method: HttpMethod, url: URL, status: number, statusText: string, details: unknown): string {
  const suggestion = getStatusSuggestion(status);
  const detailText = normalizeErrorDetails(details);

  let message = `Payload API error ${status} ${statusText} for ${method} ${url.pathname}.`;
  if (suggestion) {
    message += ` ${suggestion}`;
  }
  if (detailText) {
    message += ` Details: ${detailText}`;
  }

  return message;
}

function getStatusSuggestion(status: number): string {
  switch (status) {
    case 400:
      return "Check request parameters and body schema.";
    case 401:
      return "Authentication failed. Verify PAYLOAD_API_TOKEN and auth header settings.";
    case 403:
      return "Permission denied. Ensure the token role can access this endpoint.";
    case 404:
      return "Endpoint not found. Verify collection/global slug and PAYLOAD_API_BASE_PATH.";
    default:
      return "";
  }
}

function normalizeErrorDetails(details: unknown): string {
  if (details === null || details === undefined) {
    return "";
  }
  if (typeof details === "string") {
    return details.slice(0, 600);
  }
  try {
    return JSON.stringify(details).slice(0, 600);
  } catch {
    return String(details).slice(0, 600);
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return String(error);
}

function loadConfigFromEnv(): PayloadConfig {
  const baseUrl = process.env.PAYLOAD_BASE_URL;
  if (!baseUrl) {
    throw new Error("Missing PAYLOAD_BASE_URL. Example: PAYLOAD_BASE_URL=https://cms.example.com");
  }

  const timeoutRaw = process.env.PAYLOAD_REQUEST_TIMEOUT_MS;
  let timeoutMs = 15_000;
  if (timeoutRaw) {
    const parsed = Number(timeoutRaw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error("PAYLOAD_REQUEST_TIMEOUT_MS must be a positive number.");
    }
    timeoutMs = parsed;
  }

  const getOverrideThresholdRaw = process.env.PAYLOAD_GET_METHOD_OVERRIDE_THRESHOLD;
  let getMethodOverrideThreshold = DEFAULT_GET_METHOD_OVERRIDE_THRESHOLD;
  if (getOverrideThresholdRaw !== undefined) {
    const parsed = Number(getOverrideThresholdRaw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error("PAYLOAD_GET_METHOD_OVERRIDE_THRESHOLD must be a non-negative number.");
    }
    getMethodOverrideThreshold = Math.trunc(parsed);
  }

  return {
    baseUrl,
    apiBasePath: process.env.PAYLOAD_API_BASE_PATH ?? "/api",
    token: process.env.PAYLOAD_API_TOKEN,
    authHeader: process.env.PAYLOAD_AUTH_HEADER ?? "Authorization",
    authScheme: process.env.PAYLOAD_AUTH_SCHEME ?? "Bearer",
    timeoutMs,
    getMethodOverrideThreshold,
  };
}

async function main(): Promise<void> {
  const client = new PayloadClient(loadConfigFromEnv());
  const server = createServer(client);
  const transport = new StdioServerTransport();

  await server.connect(transport);
  console.error(`${SERVER_NAME} running on stdio`);
}

main().catch((error) => {
  const baseMessage = getErrorMessage(error);

  if (error instanceof PayloadApiError) {
    console.error(`${baseMessage} (status=${error.status})`);
  } else {
    console.error(baseMessage);
  }

  process.exit(1);
});
