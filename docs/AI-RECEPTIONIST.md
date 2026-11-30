# Setting up the AI receptionist

TICK works with **Retell AI** out of the box (the webhook and tool formats match Retell).
Vapi or ElevenLabs can be used too: point their webhooks and tools at the same URLs and adjust
`src/app/api/webhooks/voice/route.ts` if their payload shape differs.

Replace `https://tick.yourdomain.com` with your app address and `SECRET` with your `CRON_SECRET`.

---

## 1. Phone lines

Keep the company's existing UAE numbers and forward them to the AI over SIP:

1. In Retell: **Phone Numbers → Import (SIP)**. Retell gives you a SIP address.
2. With your carrier or PBX (e&, du, Bitrix24 telephony, or a SIP provider such as DIDWW or DIDLogic),
   forward each of the 10 lines to that SIP address.
3. Make test calls from a mobile to every line.

> **UAE note:** Twilio UAE geographic numbers are inbound only. Outbound calls, including over SIP
> trunks, aren't allowed. Make transfers to agents go through your own PBX or Bitrix24 telephony,
> not out of a Twilio UAE number. Test a real transfer before going live.

## 2. Create the agent

1. Retell → **Agents → Create** → "Single prompt" agent.
2. Paste the prompt from `src/lib/receptionist.ts` (the `RECEPTIONIST_PROMPT` text).
3. Voice: pick one per language you expect (test Arabic voices carefully).
4. Language: "Multilingual".

## 3. Tools (Retell → Agent → Functions → Custom function)

Each tool is a POST to TICK. Use these settings:

### `route_call`
- URL: `https://tick.yourdomain.com/api/voice/tools/route_call?key=SECRET`
- Description: "Get the phone number of the team to transfer to."
- Parameters:
```json
{ "type": "object", "properties": {
  "team": { "type": "string", "enum": ["properties", "spain"], "description": "properties = Dubai/UAE property; spain = Spain property, visa or business" }
}, "required": ["team"] }
```
Then add Retell's built-in **Transfer call** function. Set the destination to the dynamic
`transfer_number` returned by `route_call`, or create two transfer functions with fixed numbers
(`TRANSFER_PROPERTIES_NUMBER`, `TRANSFER_SPAIN_NUMBER`).

### `create_lead`
- URL: `https://tick.yourdomain.com/api/voice/tools/create_lead?key=SECRET`
```json
{ "type": "object", "properties": {
  "name": { "type": "string" },
  "phone": { "type": "string", "description": "Only if different from the number they are calling from" },
  "email": { "type": "string" },
  "team": { "type": "string", "enum": ["properties", "spain"] },
  "need": { "type": "string", "description": "What they want, in one sentence" },
  "budget": { "type": "string" },
  "timeline": { "type": "string" },
  "area": { "type": "string" },
  "language": { "type": "string" }
}, "required": ["name", "need"] }
```

### `book_viewing`
- URL: `https://tick.yourdomain.com/api/voice/tools/book_viewing?key=SECRET`
```json
{ "type": "object", "properties": {
  "datetime": { "type": "string", "description": "ISO 8601 with Dubai offset, e.g. 2026-12-01T15:00:00+04:00" },
  "property": { "type": "string" }
}, "required": ["datetime"] }
```
Creates a to-do on the lead in Bitrix24 for the agent to confirm.

### `lookup_listing` (optional)
- URL: `https://tick.yourdomain.com/api/voice/tools/lookup_listing?key=SECRET`
- Needs `LISTINGS_API_URL` (your rino_be listings endpoint). It is called with `?query=&area=&bedrooms=&max_price=&type=`.
```json
{ "type": "object", "properties": {
  "query": { "type": "string" }, "area": { "type": "string" }, "bedrooms": { "type": "number" },
  "max_price": { "type": "number" }, "type": { "type": "string" }
} }
```

## 4. Call events and post-call analysis

1. Agent → **Webhook URL**: `https://tick.yourdomain.com/api/webhooks/voice?key=SECRET`
2. Agent → **Post-call analysis** → add these fields (TICK reads them for the dashboard):

| Name | Type | Description |
|---|---|---|
| `language` | text | Language the caller spoke (English, Arabic, …) |
| `topic` | text | Short topic, e.g. "Off-plan apartment enquiry" |
| `team` | enum: properties, spain, none | Which team the caller needed |
| `caller_name` | text | Caller's name if given |
| `outcome` | enum: transferred, answered, voicemail, missed | Optional; TICK works it out otherwise |

After each call TICK saves the call, and when it's analysed it attaches the summary and recording to
the Bitrix24 lead (or creates one if `create_lead` wasn't called).

## 5. Compliance

- Start every call with a recording notice ("This call may be recorded…"). UAE PDPL applies, and GDPR for Spanish callers.
- Transcripts and recordings contain personal data. The line board is visible to the Head, Marketing Head and Sales Head roles (change this in `src/lib/roles.ts`). Set a retention period in Retell.
