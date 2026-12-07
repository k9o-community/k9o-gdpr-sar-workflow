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
