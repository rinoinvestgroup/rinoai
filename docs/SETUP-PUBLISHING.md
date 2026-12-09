# Setting up publishing (Upload-Post)

TICK posts to Instagram, Facebook, LinkedIn, YouTube and TikTok through **Upload-Post**. Upload-Post holds the logins; TICK only holds one API key.
Checked against Upload-Post's docs on 9 Dec 2026 (docs.upload-post.com).

Nothing is posted until **both** of these are true:
1. you approved the post in TICK, and
2. that platform is switched from **Dry run** to **Live** in TICK (Settings → Accounts).

Allow about 30 minutes. Do it on a computer, not a phone. Some logins open pop-ups.

---

## 1. Create the Upload-Post account (5 min)

1. Go to **https://www.upload-post.com** → **Sign up**. Use a company email that several people can reach, not a personal one.
2. Choose a plan:
   - **Free**: 10 uploads a month, 2 profiles, **no TikTok**. This is fine for a first test.
   - **Basic**: $24/month, or $16/month billed yearly. Unlimited uploads, 5 profiles, TikTok included. **You need this for all 5 accounts.**
   - Paid plans have a 15-day money-back guarantee.

## 2. Get the API key (2 min)

1. Open **https://app.upload-post.com/api-keys** → **Generate New API Key** → copy it.
2. Open `F:\rino AI\RINOAI\.env.local` in a text editor. Add this line, pasting your key after the `=`:
   ```
   UPLOAD_POST_API_KEY=
   ```
   Save the file. Don't paste the key in chat or anywhere else.
3. Restart TICK: stop `pnpm dev` with Ctrl+C, then run `pnpm dev` again.
4. In TICK: **Settings → Accounts → Test connection**. It should say "Key works · plan …".
5. Leave the key's **IP allow-list** empty. TICK on Vercel has no fixed IP address, so a restricted key would be refused.

## 3. Create the "rino" profile (1 min)

A profile holds **one account per platform**. That is exactly our case: one Instagram, one Facebook page, one LinkedIn company page, one YouTube channel and one TikTok.

- In TICK: **Settings → Accounts → Create profile "rino"**.
- If you prefer, create it in Upload-Post instead: **app.upload-post.com/manage-users** → create a profile named `rino`. The name can't be changed later.

## 4. Connect each account

In TICK, press **Connect** next to a platform (Settings → Accounts). This opens Upload-Post's sign-in page, which is valid for 48 hours and works once. Sign in to the platform there and **approve every permission it asks for**. When you're done, you come back to TICK.

You can also do this in Upload-Post: **Manage Users** → the `rino` profile → click a platform.

### Instagram

| What | Needed |
|---|---|
| Account type | **Professional** (Business or Creator). Personal accounts are refused. |
| Who signs in | Someone with the Instagram account's login (owner or a full-access member). |
| Facebook Page | **Not needed.** Upload-Post connects with "Instagram Login". |

To check the account type, open the Instagram app → Profile → ☰ → **Settings and activity** → **Account type and tools**. If it says Personal, tap **Switch to professional account** → **Business**.

If Instagram shows a security checkpoint ("Was this you?"), open instagram.com, clear it there, then reconnect.

### Facebook (company Page)

| What | Needed |
|---|---|
| Where it posts | A **Page**. Personal profiles are not supported. |
| Who signs in | A person with **Admin or Editor** access to the Rino Page (full control or task access with "Content"). |
| Their personal account | Must have a confirmed email **and** phone number on Facebook. |

When signing in, tick the Rino Page and allow "manage posts" and "read engagement".

After connecting, the TICK checklist shows **"choose the page below"**. Pick the Rino Page under **Which page to post to** → **Save pages**.

To check your role: facebook.com → switch to the Page → **Settings** → **Page setup** → **Page access**.

If Facebook later asks to "Confirm your identity before you can publish as this Page", do it in Facebook. Posting pauses for 24 hours until then.

### LinkedIn (company page)

| What | Needed |
|---|---|
| Where it posts | The **Rino company page**. By default LinkedIn would post to your personal profile, so the page must be chosen. |
| Who signs in | A person who is an **admin of the company page**. Super admin works for certain; Upload-Post's docs don't say whether "Content admin" is enough. |
| Permission | Approve the **company page** permission when asked (`rw_organization_admin`). |

After connecting, pick the company page under **Which page to post to** → **Save pages**. From Step 7, TICK sends that page's ID with every LinkedIn post, and refuses to post to LinkedIn if no page is chosen, so nothing goes to a personal profile.

To check your role: linkedin.com → the Rino company page → **Admin tools** → **Manage admins**.

### YouTube

| What | Needed |
|---|---|
| Who signs in | The Google account that owns or manages the Rino YouTube channel. If the channel is a Brand Account, choose that channel when Google asks. |
| Verification | Phone-verify the channel at **youtube.com/verify**. Without it, custom thumbnails fail. |
| Google Cloud | Not needed. Upload-Post uses its own API access. |

From Step 7, TICK marks every video as "not made for kids".

### TikTok (needs the Basic plan)

| What | Needed |
|---|---|
| Account type | Personal or Business both work. The account must be **public**: private accounts can't post publicly. |
| Who signs in | Someone with the TikTok login. |

TikTok caps posting at 15 posts a day and 5 unpublished drafts a day. If TikTok says "reached active user cap", press Reconnect in TICK.

## 5. Check the checklist in TICK

**Settings → Accounts → Ready to publish?** should show a ✓ for:
- the key set and tested
- the profile created
- each of the 5 platforms connected, with the Facebook and LinkedIn pages chosen

Each platform also shows **Mode: Dry run** or **Live**. All platforms start in Dry run.

## 6. Going live (Step 7, done together)

Before anything goes live, TICK will:
1. ask you once, then **delete all test posts** and run a fresh weekly plan;
2. post in dry run, so you can see exactly what would be sent;
3. switch **one platform at a time** to Live, only after you say so.

## Good to know

- **Logins expire.** Instagram, Facebook, LinkedIn and TikTok last about 60 days; YouTube lasts about 6 months. A Meta password change can end the Meta logins early. TICK then shows "Reconnect needed" and pauses that platform. Press **Reconnect**.
- **Daily limits per account:** Instagram 50, Facebook 25 per page, LinkedIn 150, YouTube 30, TikTok 15. TICK posts far fewer.
- Don't disconnect accounts inside Upload-Post while TICK has posts scheduled.
