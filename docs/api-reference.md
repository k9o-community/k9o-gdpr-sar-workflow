# GDPR SAR Workflow API reference

Every route, webhook, table, setting and error of GDPR SAR Workflow. For orientation, see the [README](README.md).

URL of every route: `<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api<path>`. Every route takes `Authorization: Bearer <operator-token>` and the role `PROJECT_ADMIN`. A route answers `409 EXTENSION_NOT_ENABLED` until the extension is enabled in the project, and `405 METHOD_NOT_ALLOWED` for a method the path does not serve.

An error answer is `{ "error": { "code", "message" } }`.

## Contents

1. [Functions](#1-functions)
2. [Routes](#2-routes)
3. [Tables](#3-tables)
4. [Schedules](#4-schedules)
5. [Settings](#5-settings)
6. [Events the extension writes](#6-events-the-extension-writes)
7. [Errors](#7-errors)

## 1. Functions

One function, `host`, receives every route request and the intake webhook. It also serves three lifecycle calls from the platform: `enable` and `configure` (apply the settings and save them) and `purge` (clears the install state and the saved settings; it deletes no other rows). Install state is held in memory and rebuilt from the saved settings after a restart.

## 2. Routes

A request moves through these states. A step that does not apply to the current state answers `409 GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION`.

| State | Entered by |
|---|---|
| `received` | Intake, when `enable_auto_identity_verification` is off. |
| `verifying` | Intake, when it is on; or an attestation on a `received` request. |
| `verified` | `POST /sar/identity/attest`. |
| `discovery` | `POST /sar/discovery/run`. |
| `assembling`, `pending_dpo` | `POST /sar/packages/generate` (both in one call). |
| `approved` | `POST /sar/release/sync` or `POST /sar/deliver`, once the platform has applied the release record. |
| `delivered` | `POST /sar/deliver`. |
| `rejected` | No route enters it. |

### `POST /sar/intake`

Handle method: `requests.intake`

Records a request and starts its clock.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN` |
| Idempotent | no (each call opens a new request) |
| Limits | `max_sar_requests_per_day` requests in the last 24 hours |

**Input**

| Field | Type | Required | Default | Notes |
|---|---|---|---|---|
| `requester_name` | string | yes | | Up to 200 characters; starts with a letter, then letters, spaces and `. ' -`. |
| `requester_email` | string | yes | | Up to 320 characters; a valid address; stored lower case. |
| `regulation` | string | no | `default_regulation` | `gdpr`, `ccpa` or `both`. |
| `channel` | string | no | `portal` | `portal` or `email`. |
| `notes` | string | no | empty | Up to 2,000 characters. |

A value with control or zero-width characters, an SQL meta-sequence, script or markup, or a prompt-injection marker is refused.

**Output** (`200`): `request_id`, `state`, `regulation`, `deadline_at` (ISO 8601 timestamp: receipt plus 30 days for `gdpr` and `both`, 45 for `ccpa`).

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| `GDPR_SAR_WORKFLOW_IDENTITY_VERIFICATION_FAILED` | 422 | Input refused. `message` names the layer (1 shape, 2 syntax, 3 injection markers) and the reason. | Fix the input. |
| `GDPR_SAR_WORKFLOW_MAX_REQUESTS_EXCEEDED` | 429 | The ceiling for the last 24 hours is reached. | Wait, or raise the setting. |

**Example**: `snippets/illustrative/record-request.ts`, curl `snippets/illustrative/record-request.sh`

### Email intake webhook

Handle method: `webhooks.receive`

The manifest declares a webhook ingress at the path `/gdpr-sar-workflow`: scheme `generic-hmac-sha256`, signature in the header `X-Webhook-Signature`, a timestamp in `X-Webhook-Timestamp`, and a replay window of 300 seconds. The gateway verifies the signature and refuses a stale timestamp before the extension sees the delivery, so the request needs no operator token. The extension reports its webhook path as `/extensions/gdpr-sar-workflow/gdpr-sar-workflow`.

The body is a JSON object with `requester_name`, `requester_email`, and optionally `regulation` and `notes`; the channel is `email`. It goes through the same checks and the same daily ceiling as `POST /sar/intake`, and opens a request. A refusal the sender caused (a `4xx` code) is acknowledged as `{ "accepted": false, "code": "<code>" }` and not retried; any other failure is retried by the gateway, and a retry of a delivery that already opened a request opens another.

### `GET /sar/list`

Handle method: `requests.list`

Lists open requests (every state except `delivered` and `rejected`).

| | |
|---|---|
| Called by | operator, the Console request queue |
| Needs | `PROJECT_ADMIN` |
| Idempotent | yes (read only) |
| Limits | none set by the extension |

**Output** (`200`): an array. Each element has `request_id`, `requester_email`, `requester_name`, `regulation`, `state`, `received_at`, `deadline_at`, `delivered_at` (null), `notes`, `days_until_deadline` (integer, whole days, negative after the deadline) and `overdue` (boolean).

**Example**: `snippets/illustrative/list-requests.ts`, curl `snippets/illustrative/list-requests.sh`

### `GET /sar/request`

Handle method: `requests.read`

Reads one request for the Console page: its timeline and the data categories found. It reads the extension's own tables.

| | |
|---|---|
| Called by | operator, the Console request detail |
| Needs | `PROJECT_ADMIN` |
| Idempotent | yes (read only) |
| Limits | none set by the extension |

**Input** (query): `request_id` (string, required).

**Output** (`200`): `request_id`, `requester_name`, `requester_email`, `regulation`, `state`, `received_at`, `deadline_at`, `delivered_at`, `days_until_deadline`, `overdue`, `timeline` (array of `event_type`, `at`, oldest first), `data_categories` (array of `collection_name`, `field_names`, `legal_basis`, `retention_period_days`, `source`, `redacted`) and `package` (`{ generated_at }` or null).

**Errors**: `400 INVALID_REQUEST_BODY` (no `request_id`); `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`.

**Example**: `snippets/illustrative/get-request.ts`, curl `snippets/illustrative/get-request.sh`

### `POST /sar/identity/attest`

Handle method: `identity.attest`

Records that an operator verified the requester's identity outside the platform.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN`; the operator's id is taken from the token |
| Idempotent | no (a second call on a `verified` request answers `409`) |
| Limits | none |

**Input**

| Field | Type | Required | Notes |
|---|---|---|---|
| `request_id` | string | yes | |
| `method` | string | yes | `document_check`, `existing_account` or `other`. |

**Output** (`200`): `request_id`, `state` (`verified`), `method`.

**Errors**: `400 INVALID_REQUEST_BODY` (an unknown `method`); `401 OPERATOR_REQUIRED` (no signed-in operator); `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`; `409 GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION` (the request is `verified` or further on).

**Example**: `snippets/illustrative/attest-identity.ts`, curl `snippets/illustrative/attest-identity.sh`

### `POST /sar/discovery/run`

Handle method: `discovery.run`

Searches the named collections for rows whose `email` equals the requester's, and records the personal-data field names found.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN`; the request is `verified` |
| Idempotent | no (it runs once: the request moves to `discovery`) |
| Limits | 100 rows read per collection |

**Input**

| Field | Type | Required | Notes |
|---|---|---|---|
| `request_id` | string | yes | |
| `collections` | array of string | yes | Non-empty collection slugs. |

**Output** (`200`)

| Field | Type | Notes |
|---|---|---|
| `request_id`, `state` | string | `state` is `discovery`. |
| `collections_scanned` | integer | Collections that were searched. |
| `findings` | array of object | One per collection with a matching row and at least one personal-data field: `collection_name`, `field_names` (sorted; a name equal to or containing `email`, `name`, `first_name`, `last_name`, `full_name`, `phone`, `phone_number`, `address`, `street`, `city`, `postcode`, `zip`, `dob`, `date_of_birth`, `ssn`, `national_id`, `passport`, `ip_address`, `user_id`, `customer_id` or `account_id`), `legal_basis` (`unspecified`), `retention_period_days` (`0`), `source` (`project`), `redacted` (`true` when more than one row matched). |
| `skipped` | array of object | `collection` and `reason`: `no email column`, or the `email` column is encrypted without a blind index. |
| `third_party` | string | `off`, or `unavailable` when `enable_third_party_discovery` is on. |

**Errors**: `400 INVALID_REQUEST_BODY` (`collections` missing, empty or holding an empty name); `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`; `409 GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION`; `503 GDPR_SAR_WORKFLOW_DISCOVERY_FAILED` (a collection could not be read; nothing is recorded).

**Example**: `snippets/illustrative/run-discovery.ts`, curl `snippets/illustrative/run-discovery.sh`

### `POST /sar/packages/generate`

Handle method: `packages.generate`

Assembles the response package from the stored inventory and proposes its release to the platform approval queue.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN`; the request is in `discovery`; the collection `gdpr_sar_releases` |
| Idempotent | no (each call records a package) |
| Limits | `max_packages_per_day` packages in the last 24 hours |

**Input**: `request_id` (string, required). Nothing else is read: the package is built from the stored inventory.

**Output** (`200`)

| Field | Type | Notes |
|---|---|---|
| `request_id`, `state` | string | `state` is `pending_dpo`. |
| `package` | object | `package_id`, `request_id`, `requester_email`, `requester_name`, `regulation`, `generated_at`, `data_categories` (as in `GET /sar/request`). With `redaction_mode` `auto`, a category with `redacted` `true` keeps only the field names `email`, `name`, `first_name`, `last_name` and `full_name`. |
| `release` | object | `mode` (`proposed`) and `pending_change_id` (string or null): the pending change an admin approves in the platform approval queue. |

**Errors**

| Code | Status | When | What to do |
|---|---|---|---|
| `GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION` | 409 | The request is not in `discovery`. | Take the earlier steps. |
| `GDPR_SAR_WORKFLOW_PACKAGE_GENERATION_FAILED` | 500 | The ceiling for the last 24 hours is reached, or assembly failed. | Wait, or raise the setting. |
| `GDPR_SAR_WORKFLOW_RELEASE_UNAVAILABLE` | 503 | `gdpr_sar_releases` is missing or lacks `request_id` or `package_id`; the platform could not be reached; or it refused the proposal or did not answer `202 pending_approval`. No package row is written. | Create the collection with the two text columns. |

**Example**: `snippets/illustrative/generate-package.ts`, curl `snippets/illustrative/generate-package.sh`

### `POST /sar/release/sync`

Handle method: `release.sync`

Looks for the approver's decision on a held release. When the platform has applied a record in `gdpr_sar_releases` with the request's `request_id` and its latest package's `package_id`, a `pending_dpo` request moves to `approved`.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN` |
| Idempotent | yes |
| Limits | none |

**Input**: `request_id` (string, required). **Output** (`200`): `request_id`, `state` and `released` (boolean: `true` when the request is `approved` or `delivered`). A rejection is not visible; the state stays `pending_dpo`.

**Errors**: `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`.

**Example**: `snippets/illustrative/sync-release.ts`, curl `snippets/illustrative/sync-release.sh`

### `GET /sar/packages/export`

Handle method: `packages.export`

Returns the response package of an approved request. It looks for no approval itself: call `POST /sar/release/sync` first.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN`; the request is `approved` or `delivered` |
| Idempotent | yes (read only) |
| Limits | none |

**Input** (query): `request_id` (string, required). **Output** (`200`): the `package` object above, rebuilt from the stored inventory.

**Errors**: `400 INVALID_REQUEST_BODY` (no `request_id`); `403 GDPR_SAR_WORKFLOW_DPO_APPROVAL_REQUIRED` (the request is not `approved` or `delivered`); `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`; `500 GDPR_SAR_WORKFLOW_PACKAGE_GENERATION_FAILED` (no package is recorded).

**Example**: `snippets/illustrative/export-package.ts`, curl `snippets/illustrative/export-package.sh`

### `POST /sar/deliver`

Handle method: `requests.deliver`

Records that an operator delivered the package. It sends nothing. It first looks for the platform's approval, as the release sync does.

| | |
|---|---|
| Called by | operator |
| Needs | `PROJECT_ADMIN`; the request is `approved` |
| Idempotent | no (a second call answers `403`) |
| Limits | none |

**Input**: `request_id` (string, required). **Output** (`200`): `request_id`, `state` (`delivered`), `delivered_at`.

**Errors**: `403 GDPR_SAR_WORKFLOW_DPO_APPROVAL_REQUIRED` (the request is not `approved`); `404 GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND`.

**Example**: `snippets/illustrative/record-delivery.ts`, curl `snippets/illustrative/record-delivery.sh`

### `POST /sar/timer/tick`

Handle method: `timer.tick`

Writes one `overdue` entry to the timer log for each open request past its deadline that has none, and counts requests within `overdue_alert_days_before_deadline` days of the deadline. It sends no alert and runs only when called.

| | |
|---|---|
| Called by | operator, or your scheduler |
| Needs | `PROJECT_ADMIN` |
| Idempotent | yes (one `overdue` entry per request) |
| Limits | none |

**Input**: none. **Output** (`200`): `checked` (open requests), `overdue`, `alerting` (integers).

**Example**: `snippets/illustrative/run-timer-tick.ts`, curl `snippets/illustrative/run-timer-tick.sh`

### `GET /settings`

Handle method: `settings.read`

Returns the seven settings in force (section 5). **Output** (`200`): the settings object. No route writes settings.

## 3. Tables

Five tables of the extension in your project; only the extension reads and writes them.

| Table | Key | Holds |
|---|---|---|
| `gdpr_sar_requests` | `request_id` | `requester_email`, `requester_name`, `regulation`, `state`, `received_at`, `deadline_at`, `delivered_at` (nullable), `notes`. Indexed by state and deadline, by email, and by receipt time. |
| `gdpr_sar_data_inventory` | `inventory_id` (`inv_<request id>_<source>_<collection>`) | `request_id`, `collection_name`, `field_names` (array of string), `legal_basis`, `retention_period_days`, `source`, `redacted`. |
| `gdpr_sar_response_packages` | `package_id` | `request_id`, `pdf_artifact_uri` and `json_artifact_uri` (empty), `generated_at`, `dpo_approved_by` and `dpo_approved_at` (null). |
| `gdpr_sar_timer_log` | `log_id` | `request_id`, `event_type` (`intake`, `verification`, `discovery`, `dpo`, `delivery`, `overdue`), `actor`, `timestamp`, `notes`. Written by the extension; it is not the platform audit chain. |
| `gdpr_sar_settings` | `setting_key` (`current`) | `feature_flags` (JSON, the saved settings), `updated_at`. |

The extension deletes no row.

The project collection `gdpr_sar_releases` (text columns `request_id`, `package_id`) is yours, not the extension's. The extension proposes a record into it through the approval queue and reads it to see the approval.

## 4. Schedules

None. The extension declares no cron expression and no background step. Call `POST /sar/timer/tick` from your own scheduler.

## 5. Settings

Delivered by the platform when the extension is enabled or its configuration changes; no route of the extension writes them. A change applies to the next call.

| Setting | Type | Default | Range | Meaning |
|---|---|---|---|---|
| `enable_auto_identity_verification` | boolean | `true` | | Move a new request to `verifying`. |
| `enable_third_party_discovery` | boolean | `false` | | Discovery reports `third_party` `unavailable`; no finding is added. |
| `default_regulation` | string | `gdpr` | `gdpr`, `ccpa`, `both` | Regulation of a request that names none. Any other value reads as `gdpr`. |
| `max_sar_requests_per_day` | number | `50` | | Requests in the last 24 hours. |
| `max_packages_per_day` | number | `20` | | Packages in the last 24 hours. |
| `overdue_alert_days_before_deadline` | number | `5` | | Requests this many days or fewer from the deadline count as `alerting` in the tick. |
| `redaction_mode` | string | `auto` | `auto`, `manual` | `manual` keeps every field name of a category flagged `redacted`. |

## 6. Events the extension writes

It writes the timer log (section 3) and no audit event; the platform records the actions. It triggers no workflow.

## 7. Errors

| Code | Status | Meaning | Retry |
|---|---|---|---|
| `GDPR_SAR_WORKFLOW_IDENTITY_VERIFICATION_FAILED` | 422 | Intake input refused. | After a fix. |
| `GDPR_SAR_WORKFLOW_REQUEST_NOT_FOUND` | 404 | No request has the `request_id`. | No. |
| `GDPR_SAR_WORKFLOW_INVALID_STATE_TRANSITION` | 409 | The step does not apply to the request's state. | After the earlier steps. |
| `GDPR_SAR_WORKFLOW_DISCOVERY_FAILED` | 503 | A collection could not be read. | Yes. |
| `GDPR_SAR_WORKFLOW_PACKAGE_GENERATION_FAILED` | 500 | Assembly failed, the daily ceiling is reached, or no package is recorded. | After a fix. |
| `GDPR_SAR_WORKFLOW_DPO_APPROVAL_REQUIRED` | 403 | Export or delivery before the release is approved. | After approval. |
| `GDPR_SAR_WORKFLOW_MAX_REQUESTS_EXCEEDED` | 429 | The intake ceiling is reached. | After a wait. |
| `GDPR_SAR_WORKFLOW_RELEASE_UNAVAILABLE` | 503 | The release collection or the approval queue could not be used. | After a fix. |
| `GDPR_SAR_WORKFLOW_DISCOVERY_SCOPE_REQUIRED` | 400 | Discovery was given no collection. The route refuses an empty list first, with `INVALID_REQUEST_BODY`. | After a fix. |
| `INVALID_REQUEST_BODY` | 400 | The body, a query value or a field is not valid for the call. | After a fix. |
| `OPERATOR_REQUIRED` | 401 | No signed-in operator on an attestation. | After signing in. |
| `EXTENSION_NOT_ENABLED` | 409 | The extension is not enabled in this project. | After enabling. |
| `METHOD_NOT_ALLOWED` | 405 | The method is not served on the path. | No. |

The gateway answers `K9O_UNAUTHORIZED` and `K9O_FORBIDDEN` before a request reaches the extension.
