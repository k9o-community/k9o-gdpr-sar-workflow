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
