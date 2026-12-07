# Illustrative: shows the shape of the call. Replace the placeholders for your project.
curl -X POST "<gateway-url>/@<project-slug>/extensions/gdpr-sar-workflow/api/sar/intake" \
  -H "Authorization: Bearer <operator-token>" \
  -H "Content-Type: application/json" \
  -d '{
    "requester_name": "<requester-name>",
    "requester_email": "<requester-email>",
    "regulation": "gdpr",
    "notes": "<notes>"
  }'
