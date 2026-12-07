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
