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
