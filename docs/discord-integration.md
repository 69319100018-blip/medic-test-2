# Discord webhook integration

All webhook URLs are server-side Vercel Environment Variables. Never commit webhook URLs or expose them in browser code. A Discord webhook is already bound to its target channel; the channel IDs below are identifiers for configuration checks, not request parameters.

## New channels

| Channel | Discord channel ID | Environment variable | Trigger |
| --- | --- | --- | --- |
| ลางาน | `1516786202336825434` | `DISCORD_WEBHOOK_LEAVE` | Only after a pending leave request is successfully approved or rejected. |
| ห้องเหม่อ | `1516786202500661362` | `DISCORD_WEBHOOK_IDLE` | Immediately after a signed-in doctor who is on shift sets ว.11 or ว.12. The status expires after 15 minutes. |
| ห้องใส่อีเมล | `1516786202500661364` | `DISCORD_WEBHOOK_EMAIL` | After Google OAuth links an email to a Medic account, and when that connection is disconnected. Email and account mapping are read from Neon. An admin-only button in the Google Sheets panel can also post the current list of all connected email/account pairs to backfill accounts that were linked before this integration. |
| กิจกรรมหมอ | `1516786202500661367` | `DISCORD_WEBHOOK_ACTIVITY` | When an authorized user creates a calendar event. Edits/deletions do not generate this notification. |

## Existing notification channels

| Purpose | Environment variable |
| --- | --- |
| Check-in / check-out | `DISCORD_WEBHOOK_URL` |
| Central fund | `DISCORD_WEBHOOK_FUND` |
| Stock | `DISCORD_WEBHOOK_STOCK` (legacy fallback: `DISCORD_WEBHOOK_FUND_STOCK`) |
| Vehicle registry | `DISCORD_WEBHOOK_VEHICLE` |

The doctor chat and doctor serial-number channels remain manual. This integration does not create or manage Discord channels. The email directory sync button is visible only to admins and is protected by an admin-only API check.

## ว.11 / ว.12 behavior

- Both modes require an active shift.
- ว.11 indicates a 15-minute break while remaining available to receive cases.
- ว.12 indicates a 15-minute break and temporarily unavailable for cases.
- The expiry timestamp is stored in `public.doctor_availability`; the current-duty API exposes only unexpired statuses. Status is shared across devices and disappears automatically after 15 minutes.
- A successful checkout clears the doctor's availability record.

## Database migration

Apply `migrations/005-doctor-availability.sql` before deploying the API version that reads `public.doctor_availability`.

## Vercel variables

Add the four new `DISCORD_WEBHOOK_*` variables as **Sensitive** server-side variables. Configure production only after rotating the exposed webhook URLs and updating their replacements in Vercel. Preview variables can be set separately for isolated testing.
