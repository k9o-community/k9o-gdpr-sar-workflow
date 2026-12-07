# GDPR SAR Workflow

GDPR SAR Workflow tracks a data subject access request (SAR) from intake to delivery: it starts a statutory clock, records an operator's identity attestation, scans the collections you name for the requester's personal data, assembles a category-level response package, and holds the package's release in the platform approval queue until an admin approves it. It calls no outside host and holds no credential.

## Contents

1. [Quick start](#1-quick-start)
2. [What it does and does not do](#2-what-it-does-and-does-not-do)
3. [Requirements](#3-requirements)
4. [Install and configure](#4-install-and-configure)
5. [Troubleshooting](#5-troubleshooting)
6. [What it stores and where it sends data](#6-what-it-stores-and-where-it-sends-data)
7. [Limits](#7-limits)
8. [Placeholders](#8-placeholders)
9. [Where to go next](#9-where-to-go-next)

## 1. Quick start

1. Install and enable the extension in your project ([section 4](#4-install-and-configure)). Every setting has a default.
2. Create the project collection `gdpr_sar_releases` with the text columns `request_id` and `package_id` ([section 3](#3-requirements)).
3. Install the client: `npm install @k9o/core`.

Record a request with the extension's handle. This example records a request and prints its id, state and deadline.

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

The answer is `200` with `request_id`, `state` (`verifying`), `regulation` and `deadline_at`. Next, an operator checks identity and calls `POST /sar/identity/attest`. A route answers `409 EXTENSION_NOT_ENABLED` until the extension is enabled in the project. The [usage guide](usage-guide.md) takes the request through the remaining steps. More files are in [snippets/](snippets/).

## 2. What it does and does not do

It does:

- Record a request from `POST /sar/intake` or from a signed email-to-webhook delivery, and set its deadline: 30 days for GDPR, 45 for CCPA, 30 for `both`.
- Move a request through `received`, `verifying`, `verified`, `discovery`, `assembling`, `pending_dpo`, `approved` and `delivered`, and write each change to a timer log.
- Search the collections an operator names for rows whose `email` column equals the requester's, and keep the field names it finds, never the values.
- Propose the release of the package as a record in the project collection `gdpr_sar_releases`. The platform approval queue holds it; the request stays at `pending_dpo` until the platform applies it.
- Show days left to the deadline and an `overdue` flag on every list.

It does not:

- Verify identity. It sends the requester no challenge. An operator checks identity outside the platform and records the method.
- Send the response, make a PDF or erase data. The package is read from `GET /sar/packages/export` and sent by an operator; `POST /sar/deliver` only records that this happened.
- Put the requester's data in the package. It lists categories: collection, field names, legal basis, retention and a redaction flag. Legal basis is always `unspecified` and retention `0`.
- Know the collections of a project. You name them. A collection without a column called `email`, or whose `email` is encrypted without a blind index, is skipped, and the result says so.
- See a rejection in the approval queue. A rejected release leaves the request at `pending_dpo`. No route sets the state `rejected`.
- Search other extensions' data. `enable_third_party_discovery` adds nothing; discovery reports `third_party` as `unavailable`.
- Send an overdue alert. `POST /sar/timer/tick` logs each overdue request once and counts requests near the deadline; it runs only when you call it.

## 3. Requirements

- An operator token with `PROJECT_ADMIN` for every route.
- A project collection `gdpr_sar_releases` with the text columns `request_id` and `package_id`. The extension cannot create it. Without it, package generation answers `503 GDPR_SAR_WORKFLOW_RELEASE_UNAVAILABLE`. Anyone with direct write on it can release a package: give it only to the people who approve releases.
- For discovery: read access to the project's documents and collection schemas, which the extension holds for every collection.
- `@k9o/core`, the client the Quick start example imports.

## 4. Install and configure

Enabling the extension saves the settings; every setting has a default, so none is required. The extension has no route that writes settings, and the Console **Settings** page shows them read-only: they change through the project's extension configuration, which the platform delivers to the extension. The settings that matter first:

| Setting | Default | Effect |
|---|---|---|
| `default_regulation` | `gdpr` | The regulation (and so the deadline) of a request that does not name one. |
| `enable_auto_identity_verification` | `true` | Moves a new request to `verifying`. When off it stays at `received` until an operator attests. |
| `redaction_mode` | `auto` | `auto` keeps only directly identifying field names in a category flagged for redaction. |

All seven settings are in the [API reference](api-reference.md#5-settings).

**Routes.** Served at `<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api<path>`, all for `PROJECT_ADMIN`: `GET /settings`; `POST /sar/intake`; `GET /sar/list`; `GET /sar/request`; `POST /sar/identity/attest`; `POST /sar/discovery/run`; `POST /sar/packages/generate`; `POST /sar/release/sync`; `GET /sar/packages/export`; `POST /sar/deliver`; `POST /sar/timer/tick`. The email intake is a webhook, not a route: see the [API reference](api-reference.md#2-routes).

## 5. Troubleshooting

| You see | Cause | Fix |
|---|---|---|
| `503 ..._RELEASE_UNAVAILABLE` | `gdpr_sar_releases` is missing or lacks a column, or the platform refused the proposal. | Create the collection with the two columns. |
| `409 ..._INVALID_STATE_TRANSITION` | The step does not apply to the request's state. | Read `state` with `GET /sar/request` and take the next step. |
| `403 ..._DPO_APPROVAL_REQUIRED` | Export or delivery before the release is approved. | Ask an admin to approve the release in the approval queue; call `POST /sar/release/sync`. |
| `422 ..._IDENTITY_VERIFICATION_FAILED` | The intake input was refused. | Read the message for the field and reason. |
| `skipped` in a discovery answer | A collection has no searchable `email` column. | Name another collection, or add a blind index. |

## 6. What it stores and where it sends data

**Stores**, in five tables of your project: requests (requester name, email, regulation, state, dates, a note of up to 2,000 characters), the data inventory (collection and field names, no values), package rows, the timer log, and the settings. A request holds personal data: give the tables only to the people who handle requests.

**Sends**: nothing outside the project. It reads documents and schemas of the collections you name, and proposes the release record through the project's own data route on the gateway.

## 7. Limits

| Limit | Value |
|---|---|
| Requests in the last 24 hours | 50 (`max_sar_requests_per_day`) |
| Packages in the last 24 hours | 20 (`max_packages_per_day`) |
| Requester name; email; notes | 200; 320; 2,000 characters |
| Rows read per collection in discovery | 100 |
| Webhook replay window | 300 seconds |

## 8. Placeholders

| Placeholder | Meaning | Where to find it |
|---|---|---|
| `<gateway-url>` | The project's gateway address. | Given by the platform for your project. |
| `<project-slug>` | The slug of your project. | Given by the platform for your project. |
| `<org-slug>` | The slug of your organization. | Given by the platform for your project. |
| `K9O_API_KEY` | An API key of your project, read from the environment variable of that name. | Given by the platform for your project. |
| `<operator-token>` | An operator token with the role `PROJECT_ADMIN`. | Issued in the Console. |
| `<requester-name>`, `<requester-email>` | The data subject's name and email. | The request you received. |
| `<notes>` | A free-text note on the request, up to 2,000 characters. | You write it. |
| `<request-id>` | The id of a request. | The `request_id` in the intake answer. |
| `<collection>` | The name of a project collection to search for the requester's rows. | Your project's collections. |

## 9. Where to go next

- [Usage guide](usage-guide.md): record, attest, discover, release, export, deliver and watch deadlines.
- [API reference](api-reference.md): every route, the webhook, table, setting and error.
- [Snippets](snippets/): the code files the pages quote.
