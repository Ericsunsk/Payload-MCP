import { z } from "zod/v4";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PayloadRequestClient, ToolRegistrarDeps } from "./types.js";

export function registerAuthTools(server: McpServer, client: PayloadRequestClient, deps: ToolRegistrarDeps): void {
  const {
    authCollectionFieldSchema,
    queryFieldSchema,
    localeFieldSchema,
    fallbackLocaleFieldSchema,
    dataSchema,
    toolOutputSchema,
    includeConfiguredAuthFieldSchema,
    tokenOverrideFieldSchema,
    READ_TOOL_ANNOTATIONS,
    WRITE_TOOL_ANNOTATIONS,
    encodePathSegment,
    mergeLocaleQuery,
    toToolResult,
  } = deps;
  server.registerTool(
    "payload_auth_login",
    {
      description:
        "Login for an auth-enabled collection via POST /api/{collection}/login. Returns the same token/session payload as Payload.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        credentials: dataSchema.describe("Login payload, usually { email | username, password }."),
        query: queryFieldSchema,
        includeConfiguredAuth: includeConfiguredAuthFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, credentials, query, includeConfiguredAuth }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}/login`, {
        body: credentials,
        query,
        omitConfiguredAuth: !includeConfiguredAuth,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_verify_email",
    {
      description: "Verify an auth account via POST /api/{collection}/verify/{verificationToken}.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        verificationToken: z.string().min(1).describe("Verification token from email link"),
        query: queryFieldSchema,
        includeConfiguredAuth: includeConfiguredAuthFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, verificationToken, query, includeConfiguredAuth }) => {
      const result = await client.request(
        "POST",
        `/${encodePathSegment(collection)}/verify/${encodePathSegment(verificationToken)}`,
        {
          query,
          omitConfiguredAuth: !includeConfiguredAuth,
        },
      );
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_unlock",
    {
      description: "Unlock an auth account via POST /api/{collection}/unlock.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        data: dataSchema.describe("Unlock payload, usually { email }."),
        query: queryFieldSchema,
        includeConfiguredAuth: includeConfiguredAuthFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, data, query, includeConfiguredAuth }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}/unlock`, {
        body: data,
        query,
        omitConfiguredAuth: !includeConfiguredAuth,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_forgot_password",
    {
      description: "Start password reset flow via POST /api/{collection}/forgot-password.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        data: dataSchema.describe("Forgot-password payload, usually { email }."),
        query: queryFieldSchema,
        includeConfiguredAuth: includeConfiguredAuthFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, data, query, includeConfiguredAuth }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}/forgot-password`, {
        body: data,
        query,
        omitConfiguredAuth: !includeConfiguredAuth,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_reset_password",
    {
      description: "Complete password reset via POST /api/{collection}/reset-password.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        data: dataSchema.describe("Reset-password payload, usually { token, password }."),
        query: queryFieldSchema,
        includeConfiguredAuth: includeConfiguredAuthFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, data, query, includeConfiguredAuth }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}/reset-password`, {
        body: data,
        query,
        omitConfiguredAuth: !includeConfiguredAuth,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_me",
    {
      description: "Get current user session for an auth-enabled collection via GET /api/{collection}/me.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        token: tokenOverrideFieldSchema,
        query: queryFieldSchema,
        locale: localeFieldSchema,
        fallbackLocale: fallbackLocaleFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: READ_TOOL_ANNOTATIONS,
    },
    async ({ collection, token, query, locale, fallbackLocale }) => {
      const result = await client.request("GET", `/${encodePathSegment(collection)}/me`, {
        query: mergeLocaleQuery(query, locale, fallbackLocale),
        authToken: token,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_refresh_token",
    {
      description:
        "Refresh auth token for an auth-enabled collection via POST /api/{collection}/refresh-token.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        token: tokenOverrideFieldSchema,
        body: dataSchema.optional().describe("Optional refresh payload, for example { refreshToken }."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, token, body, query }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}/refresh-token`, {
        body,
        query,
        authToken: token,
      });
      return toToolResult(result);
    },
  );

  server.registerTool(
    "payload_auth_logout",
    {
      description: "Logout current user for an auth-enabled collection via POST /api/{collection}/logout.",
      inputSchema: z.object({
        collection: authCollectionFieldSchema,
        token: tokenOverrideFieldSchema,
        body: dataSchema.optional().describe("Optional logout payload."),
        query: queryFieldSchema,
      }),
      outputSchema: toolOutputSchema,
      annotations: WRITE_TOOL_ANNOTATIONS,
    },
    async ({ collection, token, body, query }) => {
      const result = await client.request("POST", `/${encodePathSegment(collection)}/logout`, {
        body,
        query,
        authToken: token,
      });
      return toToolResult(result);
    },
  );

}
