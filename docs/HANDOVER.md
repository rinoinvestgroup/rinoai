# TICK — handover notes

**Current plan: `docs/SCOPE-RESET.md` (2026-12-08).** TICK is now only Rino's social media content and posting tool.
Earlier plans (`PHASE-8-CONTENT-STUDIO.md`, `TICK-HANDOFF.md`) are history; their safety rules still apply.

| Step | Status |
|---|---|
| 0 Backup + plan | ✅ tag `v0-command-centre`, branch `social-tool`, `docs/STEP-0-PLAN.md` |
| 1 Strip down, new nav, roles | ✅ |
| 2 Accounts + Library | ✅ (Accounts needs `UPLOAD_POST_API_KEY`) |
| 3 Create (composer) ⛔ | next |
| 4–9 | to do |

Decisions (owner, 2026-12-08): publishing through **Upload-Post** (`docs/UPLOAD-POST.md`, behind `src/lib/publish/`);
notifications by **email (Resend)**; dropped tables leads, deals, calls, agents, dm_messages; kept the unused
ad_spend_daily, social_daily, alerts tables.

## Later (not now)
- Metrics-driven "best time" (needs Step 8 data), AI images, Canva.
