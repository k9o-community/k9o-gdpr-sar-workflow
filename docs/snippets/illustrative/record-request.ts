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
