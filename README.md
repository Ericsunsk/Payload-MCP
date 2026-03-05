# payload-mcp

一个基于 TypeScript 的 MCP Server，用于将 `Payload CMS REST API` 暴露为标准 MCP tools，方便在 Claude/Codex 等客户端中直接读写 Payload 数据。

## 特性

- 覆盖 Payload 常见能力：Collection CRUD、批量 upsert、Auth、Access、Preferences、Globals、Raw API。
- 所有读工具统一支持 `locale` 与 `fallbackLocale`。
- GET 查询过长时自动降级为 `POST + X-Payload-HTTP-Method-Override: GET`。
- 高频读写工具提供稳定结构化输出，便于 agent 直接消费。
- 按查询批量更新/删除内置安全护栏（`dryRun` / `maxAffected` / `requireConfirm`）。
- 纯 `stdio` 运行模式，适配主流 MCP 客户端配置。

## 快速开始

```bash
npm install
cp .env.example .env
npm run build
npm run start
```

开发模式：

```bash
npm run dev
```

## 环境变量

`.env.example` 已给出完整模板：

```env
PAYLOAD_BASE_URL=https://cms.example.com
PAYLOAD_API_BASE_PATH=/api
PAYLOAD_API_TOKEN=
PAYLOAD_AUTH_HEADER=Authorization
PAYLOAD_AUTH_SCHEME=Bearer
PAYLOAD_REQUEST_TIMEOUT_MS=15000
PAYLOAD_GET_METHOD_OVERRIDE_THRESHOLD=1800
```

说明：

- `PAYLOAD_BASE_URL`：必填，Payload 站点地址（如 `https://cms.example.com`）。
- `PAYLOAD_API_BASE_PATH`：可选，默认 `/api`。
- `PAYLOAD_API_TOKEN`：可选，默认会作为服务级 token 发送。
- `PAYLOAD_AUTH_HEADER`：可选，默认 `Authorization`。
- `PAYLOAD_AUTH_SCHEME`：可选，默认 `Bearer`；留空则直接发送裸 token。
- `PAYLOAD_REQUEST_TIMEOUT_MS`：可选，默认 `15000`，请求超时毫秒数。
- `PAYLOAD_GET_METHOD_OVERRIDE_THRESHOLD`：可选，默认 `1800`；当 GET query 长度超过该值时触发 method-override，设为 `0` 可禁用。

## 工具清单

### 1) Collection 文档工具

- `payload_find_documents`：查询集合文档（`GET /api/{collection}`）
- `payload_count_documents`：统计集合文档数量（`GET /api/{collection}/count`）
- `payload_find_documents_auto_paginate`：自动翻页聚合查询（连续调用 `GET /api/{collection}`）
- `payload_get_document`：读取单条文档（`GET /api/{collection}/{id}`）
- `payload_create_document`：创建文档（`POST /api/{collection}`）
- `payload_update_document`：更新文档（`PATCH /api/{collection}/{id}`）
- `payload_update_documents_by_query`：按查询条件批量更新（`PATCH /api/{collection}`，支持安全护栏）
- `payload_delete_document`：删除文档（`DELETE /api/{collection}/{id}`）
- `payload_delete_documents_by_query`：按查询条件批量删除（`DELETE /api/{collection}`，支持安全护栏）
- `payload_batch_upsert_documents`：批量 upsert（按 `matchField` 查找后自动更新或创建）

### 2) Access / Preference 工具

- `payload_get_access`：读取权限访问结果（`/api/access`、`/api/{slug}/access`、`/api/{collection}/access/{id}`）
- `payload_get_preference`：读取偏好设置（`GET /api/payload-preferences/{key}`）
- `payload_set_preference`：写入偏好设置（`POST /api/payload-preferences/{key}`）
- `payload_delete_preference`：删除偏好设置（`DELETE /api/payload-preferences/{key}`）

### 3) Auth 工具

- `payload_auth_login`：登录认证集合（`POST /api/{collection}/login`）
- `payload_auth_verify_email`：邮箱验证（`POST /api/{collection}/verify/{verificationToken}`）
- `payload_auth_unlock`：解锁账户（`POST /api/{collection}/unlock`）
- `payload_auth_forgot_password`：发起重置密码（`POST /api/{collection}/forgot-password`）
- `payload_auth_reset_password`：完成重置密码（`POST /api/{collection}/reset-password`）
- `payload_auth_me`：获取当前登录用户（`GET /api/{collection}/me`）
- `payload_auth_refresh_token`：刷新 token（`POST /api/{collection}/refresh-token`）
- `payload_auth_logout`：登出当前用户（`POST /api/{collection}/logout`）

### 4) Global / Utility 工具

- `payload_get_global`：读取 Global（`GET /api/globals/{slug}`）
- `payload_update_global`：更新 Global（`POST /api/globals/{slug}`）
- `payload_raw_get`：GET 调用任意 Payload API 路径（相对 `/api`）
- `payload_raw_write`：POST/PATCH/PUT 调用任意 Payload API 路径（相对 `/api`）
- `payload_raw_delete`：DELETE 调用任意 Payload API 路径（相对 `/api`）

## 在 MCP 客户端接入（stdio）

以下为典型 `mcpServers` 配置示例（按你的客户端格式调整）：

```json
{
  "mcpServers": {
    "payload": {
      "command": "node",
      "args": ["/absolute/path/to/Payload/dist/index.js"],
      "env": {
        "PAYLOAD_BASE_URL": "https://cms.example.com",
        "PAYLOAD_API_BASE_PATH": "/api",
        "PAYLOAD_API_TOKEN": "your-token"
      }
    }
  }
}
```

## 使用说明

- `query` 支持两种形式：
  - Payload 扁平键（例如 `where[title][equals]`）
  - 嵌套对象（会自动序列化为 Payload bracket 语法）
- 读操作工具都支持 `locale` 与 `fallbackLocale`（转为 `locale` / `fallback-locale` 查询参数）。
- `payload_find_documents_auto_paginate` 返回聚合后的 `docs`、`pagesFetched`、`stopReason`，并带上限（`maxPages` / `maxDocs`）。
- `payload_batch_upsert_documents` 默认 `matchField=id`，`concurrency` 默认 5（最大 20）；若 `continueOnError=false` 会自动串行。
- `payload_update_documents_by_query` 与 `payload_delete_documents_by_query` 默认仅返回预检结果；设置 `requireConfirm=true` 才会执行。可先用 `dryRun=true` 预览影响范围，并用 `maxAffected` 做硬限制。
- `payload_auth_login` / `payload_auth_verify_email` / `payload_auth_unlock` / `payload_auth_forgot_password` / `payload_auth_reset_password` 默认不携带 `PAYLOAD_API_TOKEN`，更适合公开认证流程。
- `payload_auth_me` / `payload_auth_refresh_token` / `payload_auth_logout` 可通过 `token` 参数覆盖认证头。
- `payload_raw_get` / `payload_raw_write` / `payload_raw_delete` 的 `path` 都必须是相对 `/api` 的路径（如 `/posts`、`/users/me`），不要带 `?query`。

## 常见问题

- 启动报 `Missing PAYLOAD_BASE_URL`：检查 `.env` 是否存在并包含有效 URL。
- 401/403：确认 `PAYLOAD_API_TOKEN` 与 Payload 角色权限是否匹配。
- 404：确认 `collection/global slug`、`PAYLOAD_API_BASE_PATH` 是否正确。
- 请求超时：调大 `PAYLOAD_REQUEST_TIMEOUT_MS`，或检查 Payload 服务可达性。
