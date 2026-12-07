import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdpr = k9o.extensions.get("gdpr-sar-workflow");

try {
  // Log each overdue request once in the timer log.
  const tick = await gdpr.timer.tick();
  console.log(tick.checked, tick.overdue, tick.alerting);
} catch (error) {
  console.log(`Subject access call refused: ${error instanceof Error ? error.message : error}`);
}
