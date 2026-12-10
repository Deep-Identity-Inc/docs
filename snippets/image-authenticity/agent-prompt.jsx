// The Build with your AI agent prompt. Plain text, no backticks.
// Keep its facts in step with the Image Authenticity pages (limits, timings, codes).
export const IA_AGENT_PROMPT = `Build a claims-photo authenticity checker using the deepidv Image Authenticity API.

Read these pages before writing code (each is plain Markdown):
https://docs.deepidv.com/api-reference/image-authenticity/quickstart.md
https://docs.deepidv.com/api-reference/image-authenticity/results.md
https://docs.deepidv.com/api-reference/image-authenticity/drawing-regions.md
https://docs.deepidv.com/api-reference/image-authenticity/webhooks.md
https://docs.deepidv.com/api-reference/image-authenticity/errors.md
https://docs.deepidv.com/api-reference/image-authenticity/troubleshooting.md
https://docs.deepidv.com/api-reference/image-authenticity/sandbox.md
Use only endpoints, fields and values from those pages. If something you need isn't there, ask me instead of guessing. When a call fails, look up the status and code in troubleshooting.md before changing code.

SECURITY (non-negotiable)
- Call deepidv only from my server. Read the key from the DEEPIDV_API_KEY environment variable and send it in the x-api-key header.
- Never send the key to a browser or mobile app, never put it in a client bundle, URL, log line or error message, and never commit it.
- Browsers upload photos to my server, never directly to deepidv. Check type and size on my server first.
- Never log upload URLs, preview_url values, image bytes or base64 image strings.
- Verify every webhook signature before parsing or acting on the body.

API BASICS
- Base URL https://api.deepidv.com. All paths start with /v1/authenticity/images. JSON in and out, snake_case keys.
- Images only, up to 20 MB (20,971,520 bytes): JPEG, PNG, WEBP, HEIC/HEIF, AVIF, TIFF, BMP, GIF (first frame). No image URLs, no PDF or video.
- Put the claim number in external_id (1-128 characters). metadata takes up to 20 string pairs: keys 1-40 characters, values up to 500. Both are echoed back on every read and in webhooks. Don't put personal data in them.
- Unknown request fields are rejected with 400.

SUBMITTING AN IMAGE
- Files up to 7 MB decoded: one call. POST /v1/authenticity/images with {"image": "<base64 of the file bytes>", "filename": "<original filename>", "external_id": "<claim number>"}. A data URL (data:image/jpeg;base64,...) is also accepted. Don't send content_type with image. The scan starts immediately and is charged.
- Larger files (up to 20 MB): three calls.
  1. POST /v1/authenticity/images with {"filename", "content_type", "size_bytes", "external_id"}. The response has status AWAITING_UPLOAD and upload: {url, method, headers, expires_at}.
  2. PUT the raw file bytes to upload.url. Send every header in upload.headers exactly as given (today Content-Type and x-amz-tagging; more may be added), never hard-code them, and don't send x-api-key. The body length must equal size_bytes. A missing or changed header gives a 403 from storage. The URL expires after 15 minutes. If it expires first, repeat step 1 with the same Idempotency-Key and body to get a fresh URL.
  3. POST /v1/authenticity/images/{id}/submit. This starts the scan and charges it. Calling submit again is safe and charges nothing.
- Up to 10 files: POST /v1/authenticity/images/batch with {"items": [...]}, where each item is the upload form {"filename", "content_type", "size_bytes", "external_id"}. Batch takes no base64 images. The response is {"object": "list", "data": [scans]}. PUT and submit each scan as in steps 2 and 3.
- Send an Idempotency-Key header on every create and batch call: a new UUID for each new scan or batch, and the same key and body when retrying that request. This prevents duplicate scans and double charges. Keys are remembered for 24 hours. A replayed response has the header Idempotent-Replayed: true and shows the scans as they are now.

GETTING RESULTS
- Status moves AWAITING_UPLOAD -> PROCESSING -> COMPLETE or FAILED. EXPIRED means the image was never uploaded or submitted within 1 hour. DELETED means the scan was deleted: its image, result, filename, external_id and metadata are erased, so keep anything you need (claim number, result) in your own database before deleting.
- Use webhooks in production. Add an endpoint subscribed to authenticity.image.completed and authenticity.image.failed.
  - Verify the deepidv-webhook-signature header (t=<unix seconds>,v1=<hex>) against the raw request body before parsing JSON: HMAC-SHA256 over "<t>.<raw body>" with the full signing secret from DEEPIDV_WEBHOOK_SECRET (it starts with whsec_), constant-time compare, accept any matching v1, and reject timestamps more than 5 minutes from now.
  - Return 2xx within 10 seconds, process asynchronously, and ignore event ids you've already handled (the id is also in the deepidv-event-id header).
  - The event's data is the scan object, with preview_url set to null.
  - Webhooks are sent only for scans created with a live key. Sandbox scans never send them.
- Also implement polling as a fallback: GET /v1/authenticity/images/{id} every 3 seconds, backing off to 15 seconds, until the status is COMPLETE, FAILED, EXPIRED or DELETED.
  - A charged scan with no result by the processing time limit (see "Processing time limit" in results.md) is failed automatically with PROCESSING_FAILED, refunded, and sent as an authenticity.image.failed webhook. A result that arrives later is discarded. Submitting that scan again charges nothing and returns it FAILED; to retry, create a new scan.
  - Poll any scan you haven't heard about a few minutes after that limit, in case your endpoint missed the webhook.
- To list scans, GET /v1/authenticity/images with optional status, verdict, external_id, created_from, created_to, limit (1-100, default 25) and cursor (next_cursor while has_more is true). created_from and created_to are inclusive and take a date (2026-12-01 = that whole UTC day) or an RFC 3339 timestamp with Z or an offset (URL-encode + as %2B). A scan that reads FAILED with RESULT_UNAVAILABLE is listed under status=FAILED.
- Store the result JSON and the scan id with the claim. Never store preview_url: it expires after 15 minutes and is null in webhooks and in create and submit responses. Call GET for a fresh one when you show the image.

SHOWING THE RESULT
- result.verdict and result.risk_score: AUTHENTIC (0-30) = pass; INCONCLUSIVE (31-64) = send to manual review; EDITED or AI_GENERATED (65-100) = flag for investigation. Treat any value you don't recognize as INCONCLUSIVE, and ignore fields you don't recognize.
- Show the verdict, risk score, confidence, summary, findings (title, detail, severity), document_checks (expected vs found), and file.notes. file.notes are informational, never evidence on their own. A document check with NOT_CHECKABLE is not a failure.
- A FAILED scan has no result. Branch on error.code (PROCESSING_FAILED, UNSUPPORTED_IMAGE, IMAGE_UNREADABLE, RESULT_UNAVAILABLE) and show your own message. error.message is the same fixed text on GET and in the webhook; use it for logs only.
- RESULT_UNAVAILABLE means the analysis finished but the result can't be returned. Don't resubmit; alert an admin to contact support with the scan id.
- Render every string from the API as text (escape it). Never inject it as HTML.
- Use the verdict to route a claim, not as the only reason to deny one.

DRAWING REGIONS
- A region is {x, y, w, h}: fractions (0-1) of the image width and height, origin top-left, after the photo's orientation is applied.
- Display preview_url as an <img> with display:block, max-width:100%, height:auto inside a wrapper with position:relative and display:inline-block. Never use object-fit on it.
- Place each box absolutely at left = x*100%, top = y*100%, width = w*100%, height = h*100%.
- Box findings that have a region, except categories AUTHENTIC_SIGNAL and DOCUMENT_INCONSISTENCY, then document_checks with status FAIL that have a region. Number them 1, 2, 3 in that order, and show the same numbers in the findings list. Colors: HIGH red, MEDIUM amber, LOW blue, INFO grey; failed document checks red.
- Finding and check ids (such as F1 or D1) are opaque strings, unique only within one result. Use them to link boxes to list items, never as keys across scans.
- If preview_url is null or image_expired is true, show the numbered findings list without the image.

ERRORS AND RETRIES
- Errors look like {"error": "<message>", "code": "<code>"}, sometimes with extra fields (param, index, reason, limit, retry_after, detected_content_type, expected, actual). Branch on code, and for 400 also on param (the field, query parameter or header that is wrong, such as size_bytes, items[2].content_type or created_from). Never branch on the message text. Authentication errors can have no code, so branch on the HTTP status for those.
- Retry with exponential backoff and jitter only on network errors, 429 rate_limited (wait for the Retry-After header first), 500 and 503, reusing the same Idempotency-Key.
- Never retry other 4xx unchanged:
  - 400 invalid_request: fix the input named by param; if it came from a user upload, show a clear message. 413 file_too_large and 415 unsupported_media_type: show a clear message to the user.
  - 401, or 403 without a code (including {"message": "Forbidden"}): the API key is missing or invalid. Stop and alert an admin.
  - 403 authenticity_not_enabled or LIVE_API_ACCESS_REQUIRED: the account isn't set up for this. Alert an admin.
  - 402 insufficient_balance: alert an admin; nothing was charged. On submit, the scan stays AWAITING_UPLOAD, so submit again after a top-up within 1 hour of creating it.
  - 404 not_found: the scan doesn't exist for this key, or the id is malformed. Sandbox and live keys can't see each other's scans.
  - 409 invalid_state with reason idempotency_key_reused: the body changed, so start a new attempt with a new key.
  - 409 invalid_state with reason idempotency_key_in_progress: wait, then retry the same request with backoff for up to about a minute. If it still says in progress, list scans by the external_id you sent (GET /v1/authenticity/images?external_id=...). Use the scan if one exists; only if none exists, retry with a new Idempotency-Key. Never loop on the old key: it can stay in progress for up to 24 hours.
  - Any other 409 invalid_state, or 422 upload_missing / upload_size_mismatch: GET the scan. If it is EXPIRED, create a new scan with a new Idempotency-Key. Otherwise redo the upload or move on.
- Default limits are 30 scans per minute and 1,000 per day per organization, in fixed windows (the minute resets on the minute, the day at 00:00 UTC). A batch of 10 counts as 10.
- Every FAILED scan is refunded automatically, except RESULT_UNAVAILABLE. To retry, create a new scan.
- DELETE /v1/authenticity/images/{id} permanently erases the image, result, filename, external_id and metadata; it can't be undone and doesn't refund. A deleted scan returns 200 with status DELETED and null fields, and no longer matches an external_id list filter. A PROCESSING scan returns 409.

SANDBOX FIRST
- Build and test with a sandbox key in DEEPIDV_API_KEY. Sandbox scans are free, complete immediately with sample results, and use separate rate-limit counters.
- Choose a fixture by putting one of these words in the filename or external_id: authentic, edited, ai_generated, inconclusive, document_fail, failed. With no hint you get authentic. Use one hint per field.
- Write one automated test per fixture, including the failed path, the region overlay (edited, document_fail) and a webhook signature test with a wrong secret. Sandbox sends no webhooks, so test the webhook endpoint with payloads your tests sign themselves. I can also send a signed test event from the Admin Console (Developer Tools > Webhooks > Send Test Event); its scan id doesn't exist, so GET on it returns 404 and the handler must cope.
- Going live must only mean changing DEEPIDV_API_KEY and setting DEEPIDV_WEBHOOK_SECRET to the live endpoint's signing secret. I'll register the webhook endpoint in the deepidv Admin Console myself; don't try to do it from code.

WHAT TO BUILD
1. A server endpoint that accepts 1-10 photos plus an optional claim reference, validates them, submits each one, and saves the scan ids.
2. A webhook endpoint with signature verification, plus the polling fallback.
3. A results view: verdict badge, risk score, summary, the image with numbered region boxes linked to the findings list, document checks and file notes.
4. Tests against the sandbox fixtures, and a README listing DEEPIDV_API_KEY and DEEPIDV_WEBHOOK_SECRET.

BEFORE YOU FINISH, CONFIRM
- The API key appears nowhere in client code, built assets, logs or the repo.
- Upload URLs, preview_url values and image bytes never appear in logs.
- Every create and batch call sends an Idempotency-Key, and retries reuse it.
- Uploads forward every header in upload.headers; none are hard-coded.
- Webhook signatures are verified on the raw body before parsing.
- Scans with no webhook a few minutes after the processing time limit are polled.
- preview_url is never stored.
- Region boxes line up on a portrait photo and on a landscape photo.
- All sandbox fixture tests pass.
`;
