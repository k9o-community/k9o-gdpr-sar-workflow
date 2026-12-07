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
