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
