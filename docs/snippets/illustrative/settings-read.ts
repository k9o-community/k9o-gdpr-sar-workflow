// Illustrative: shows the shape of the call. Replace the placeholders for your project.
// Read effective feature-flag settings.

import { createClient } from "@k9o/core";

const k9o = createClient({
  apiKey: process.env.K9O_API_KEY,
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
});

const gdprSarWorkflow = k9o.extensions.get("gdpr-sar-workflow");

try {
  const result = await gdprSarWorkflow.settings.read();
  console.log(result);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
}
