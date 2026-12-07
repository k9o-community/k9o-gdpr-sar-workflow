# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/identity/attest" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "request_id": "<request-id>",
    "method": "document_check"
  }'
