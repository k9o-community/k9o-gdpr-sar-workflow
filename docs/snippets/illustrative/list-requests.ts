import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // List the open requests with the days left to their deadline.
  const requests = await gdpr.requests.list();
  // The result is an array. daysUntilDeadline is negative and overdue is true after the deadline.
  for (const r of requests) console.log(r.request_id, r.state, r.daysUntilDeadline, r.overdue);
} catch (error) {
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
