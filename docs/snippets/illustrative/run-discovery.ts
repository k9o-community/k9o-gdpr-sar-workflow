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
