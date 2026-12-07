# GDPR SAR Workflow usage guide

Tasks, in the order you do them for one request. The calls are in the [API reference](api-reference.md); the placeholders are in the [README](README.md#8-placeholders). The calls need the `PROJECT_ADMIN` role. A handle method sends one request to the extension's declared route, with the caller's credential, and the gateway admits operator sessions only.

| Placeholder | Meaning |
|---|---|
| `<request-id>` | The `request_id` that intake answered with. |
| `<notes>` | A note from the requester about scope, up to 2,000 characters. |
| `<collection>` | The slug of a project collection to scan. |

## Contents

1. [Record a request](#1-record-a-request)
2. [Record the identity check](#2-record-the-identity-check)
3. [Find the requester's data](#3-find-the-requesters-data)
4. [Propose the release and read the decision](#4-propose-the-release-and-read-the-decision)
5. [Export the package and record delivery](#5-export-the-package-and-record-delivery)
6. [Watch the deadlines](#6-watch-the-deadlines)

## 1. Record a request

**Goal**: open a request and start its statutory clock.

**Before you start**: the extension is enabled, and the project collection `gdpr_sar_releases` exists (task 4 needs it).

1. Send `POST /sar/intake` with `requester_name`, `requester_email` and optionally `regulation` (`gdpr`, `ccpa` or `both`; the default is the `default_regulation` setting), `channel` (`portal` or `email`) and `notes`.

`snippets/illustrative/record-request.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Record a subject access request and print its id, state and deadline.
  const request = await gdpr.requests.intake({
    body: {
      requester_name: "<requester-name>",
      requester_email: "<requester-email>",
      regulation: "gdpr",
      notes: "<notes>",
    },
  });
  // state is verifying when enable_auto_identity_verification is on, else received. Keep request_id.
  console.log(request.request_id, request.state, request.deadline_at);
} catch (error) {
  // GDPR_SAR_WORKFLOW_IDENTITY_VERIFICATION_FAILED: the input was refused; the message names the layer and the reason.
  // GDPR_SAR_WORKFLOW_MAX_REQUESTS_EXCEEDED: the ceiling for the last 24 hours is reached.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/record-request.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/intake" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "requester_name": "<requester-name>",
    "requester_email": "<requester-email>",
    "regulation": "gdpr",
    "notes": "<notes>"
  }'
```

An email-to-webhook delivery opens a request the same way; see the [API reference](api-reference.md#2-routes).

**Check**: `200` with `request_id`, `state` (`verifying`, or `received` when `enable_auto_identity_verification` is off), `regulation` and `deadline_at` (30 days for `gdpr` and `both`, 45 for `ccpa`). `GET /sar/list` shows it.

**When it goes wrong**: `422 GDPR_SAR_WORKFLOW_IDENTITY_VERIFICATION_FAILED` (the input was refused at one of four checks: shape, syntax, injection markers, normalisation; the message names the field and the reason); `429 GDPR_SAR_WORKFLOW_MAX_REQUESTS_EXCEEDED` (50 requests in the last 24 hours). Each call opens a new request, so a repeated call opens a second one.

**Next**: task 2.

## 2. Record the identity check

**Goal**: record that an operator verified the requester outside the platform.

**Before you start**: you have checked the requester's identity yourself. The extension sends the requester no challenge.

1. Send `POST /sar/identity/attest` with `request_id` and `method`: `document_check`, `existing_account` or `other`.

`snippets/illustrative/attest-identity.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Record that you checked the requester's identity outside the platform.
  const attested = await gdpr.identity.attest({ body: { request_id: "<request-id>", method: "document_check" } });
  // The attesting operator is taken from your token, not from the input.
  console.log(attested.state, attested.method);
} catch (error) {
  // INVALID_REQUEST_BODY: method is not document_check, existing_account or other.
  // GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND, or GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION: the request is past this step.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/attest-identity.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/identity/attest" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "<request-id>",
    "method": "document_check"
  }'
```

**Check**: `200` with `state` `verified`. The timer log records your operator id and the method.

**When it goes wrong**: `409 GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION` (the request is already verified or further on); `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`; `400 INVALID_REQUEST_BODY` (an unknown `method`).

**Next**: task 3.

## 3. Find the requester's data

**Goal**: list which collections hold the requester's personal data.

**Before you start**: the request is `verified`. Know which collections to scan: the extension cannot list them.

1. Send `POST /sar/discovery/run` with `request_id` and `collections`.

`snippets/illustrative/run-discovery.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Scan the collections you name for rows whose email is the requester's.
  const discovery = await gdpr.discovery.run({ body: { request_id: "<request-id>", collections: ["<collection>"] } });
  // findings lists field names and counts only. skipped says why a collection was not searched.
  console.log(discovery.state, discovery.collections_scanned, discovery.findings, discovery.skipped);
} catch (error) {
  // INVALID_REQUEST_BODY: collections is missing or empty.
  // GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION: the request is not verified.
  // GDPR_SAR_WORKFLOW_DISCOVERY_FAILED: a collection could not be read; nothing was recorded.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/run-discovery.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/discovery/run" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "<request-id>",
    "collections": [
      "<collection>"
    ]
  }'
```

**Check**: `200` with `state` `discovery`, `collections_scanned`, `findings` and `skipped`. A finding is a collection with a matching row: `collection_name`, `field_names` (personal-data field names present in the matching rows), `legal_basis` (`unspecified`), `retention_period_days` (`0`), `source` (`project`) and `redacted` (`true` when more than one row matched, because other people's data may share the collection). No value is kept.

**When it goes wrong**: `409 GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION` (not `verified`; discovery runs once per request); `503 GDPR_SAR_WORKFLOW_DISCOVERY_FAILED` (a collection could not be read; nothing is recorded and the state does not change); `skipped` with a reason (no `email` column, or encrypted without a blind index).

**Next**: task 4.

## 4. Propose the release and read the decision

**Goal**: assemble the package and hold its release for approval in the platform approval queue.

**Before you start**: the request is in `discovery`, and `gdpr_sar_releases` has the text columns `request_id` and `package_id`.

1. Send `POST /sar/packages/generate` with `request_id`.

`snippets/illustrative/generate-package.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Assemble the response package and propose its release to the approval queue.
  const generated = await gdpr.packages.generate({ body: { request_id: "<request-id>" } });
  // The request is now pending_dpo. An admin approves release.pending_change_id in the platform approval queue.
  console.log(generated.state, generated.release.pending_change_id, generated.package.package_id);
} catch (error) {
  // GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION: discovery has not run.
  // GDPR_SAR_WORKFLOW_RELEASE_UNAVAILABLE: the gdpr_sar_releases collection is missing or lacks a column, or the platform refused the proposal.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/generate-package.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/packages/generate" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "<request-id>"
  }'
```

2. Ask an admin to approve the pending change `release.pending_change_id` in the platform approval queue.
3. Send `POST /sar/release/sync` with `request_id`.

`snippets/illustrative/sync-release.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Look for the approver's decision on a held release.
  const release = await gdpr.release.sync({ body: { request_id: "<request-id>" } });
  // released is true once the platform has applied the release record; the request is then approved.
  console.log(release.state, release.released);
} catch (error) {
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/sync-release.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/release/sync" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "<request-id>"
  }'
```

**Check**: generation answers `200` with `state` `pending_dpo`, `package` and `release` (`mode` `proposed`). After approval, the sync answers `released: true` and `state` `approved`. Before it, `released` is `false` and the state is unchanged.

**When it goes wrong**: `503 GDPR_SAR_WORKFLOW_RELEASE_UNAVAILABLE` (the collection is missing or lacks a column, the platform could not be reached, or it did not queue the proposal; no package row is written); `500 GDPR_SAR_WORKFLOW_PACKAGE_GENERATION_FAILED` (20 packages in the last 24 hours). A rejected proposal is not visible: the request stays at `pending_dpo`.

**Next**: task 5.

## 5. Export the package and record delivery

**Goal**: take the approved package, send it yourself, and record that you did.

**Before you start**: the request is `approved`.

1. Send `GET /sar/packages/export?request_id=<request-id>`, and send the package to the requester by your own means.

`snippets/illustrative/export-package.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Read the response package of an approved request.
  const exported = await gdpr.packages.export({ query: { request_id: "<request-id>" } });
  // The package lists data categories (collection, field names, legal basis, retention), not the requester's data.
  console.log(exported.package_id, exported.data_categories);
} catch (error) {
  // GDPR_SAR_WORKFLOW_DPO_APPROVAL_REQUIRED: the release has not been approved.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/export-package.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X GET "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/packages/export?request_id=<request-id>" \
  -H "Authorization: Bearer <operator-token>"
```

2. Send `POST /sar/deliver` with `request_id`.

`snippets/illustrative/record-delivery.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Record that you sent the approved package to the requester. This call sends nothing.
  const delivered = await gdpr.requests.deliver({ body: { request_id: "<request-id>" } });
  console.log(delivered.state, delivered.delivered_at);
} catch (error) {
  // GDPR_SAR_WORKFLOW_DPO_APPROVAL_REQUIRED: the request is not approved.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/record-delivery.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/deliver" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "<request-id>"
  }'
```

**Check**: export answers `200` with `package_id`, the requester's name, email and regulation, and `data_categories`. Delivery answers `state` `delivered` and `delivered_at`; the request leaves `GET /sar/list`.

**When it goes wrong**: `403 GDPR_SAR_WORKFLOW_DPO_APPROVAL_REQUIRED` (the release has not been approved; export does not look for the approval, so call `POST /sar/release/sync` first; delivery looks for it itself).

**Next**: task 6.

## 6. Watch the deadlines

**Goal**: see which requests are close to or past their deadline.

1. Send `GET /sar/list` for the open requests, or `GET /sar/request?request_id=<request-id>` for one with its timeline.

`snippets/illustrative/list-requests.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // List the open requests with the days left to their deadline.
  const requests = await gdpr.requests.list();
  // The result is an array. daysUntilDeadline is negative and overdue is true after the deadline.
  for (const r of requests) console.log(r.request_id, r.state, r.daysUntilDeadline, r.overdue);
} catch (error) {
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/list-requests.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X GET "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/list" \
  -H "Authorization: Bearer <operator-token>"
```

`snippets/illustrative/get-request.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Read one request with its timeline and the data categories found.
  const request = await gdpr.requests.read({ query: { request_id: "<request-id>" } });
  console.log(request.state, request.daysUntilDeadline, request.timeline, request.data_categories, request.package);
} catch (error) {
  // INVALID_REQUEST_BODY: request_id is missing. GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND.
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/get-request.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X GET "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/request?request_id=<request-id>" \
  -H "Authorization: Bearer <operator-token>"
```

2. Send `POST /sar/timer/tick` from your own scheduler (`snippets/illustrative/run-timer-tick.ts`, curl `snippets/illustrative/run-timer-tick.sh`). It writes one `overdue` entry to the timer log for each overdue request, once.

`snippets/illustrative/run-timer-tick.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Log each overdue request once in the timer log.
  const tick = await gdpr.timer.tick();
  console.log(tick.checked, tick.overdue, tick.alerting);
} catch (error) {
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
```

`snippets/illustrative/run-timer-tick.sh`

```sh
# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/timer/tick" \
  -H "Authorization: Bearer <operator-token>"
```

**Check**: the list answers an array; `days_until_deadline` is negative and `overdue` is `true` after the deadline. The tick answers `checked`, `overdue` and `alerting` (requests within `overdue_alert_days_before_deadline` days of the deadline). The tick sends no alert.

**When it goes wrong**: nothing logs an overdue request until you call the tick; the list shows the flag without it.

## More operations

| Operation | Route | Platform SDK | curl |
|---|---|---|---|
| `settings.read` | `GET /settings` | [SDK](snippets/illustrative/settings-read.ts) | [curl](snippets/illustrative/settings-read.sh) |
