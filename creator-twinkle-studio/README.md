# Twinkle Creator Studio

A Windows desktop studio for one custom Christmas gift-goal tree. The approved snowy tree has three small crystal gun ornaments, crimson baubles, warm lights, and a gold star.

## Using the app

1. Open **Twinkle Creator Studio** on the streaming PC. The download includes the runtime; Node.js and TikOps are not needed.
2. Go LIVE on TikTok. Enter the creator's TikTok username and click **Connect**.
3. Choose a gift from the searchable list, enter the required quantity, and click **Set gift goal**. This starts that goal at zero.
4. Once the capture status says it is ready, click **Copy** and add that HTTPS `.com` URL as a browser/link source in TikTok LIVE Studio. The capture page is transparent and does not require a sign-in. A 640 × 960 source is a useful starting canvas; resize its placement to fit the stream.
5. Keep the studio open while streaming so it can receive gifts and update the source.

## Goal behavior

Only the selected gift advances the goal. The app counts the number of gifts, not their total coin value. Lights turn on from the lowest branches upward. Lit bulbs gently twinkle at different times, with small warm glints; unearned bulbs stay dark. At completion all lights and the star glow.

**Manual mode:** the completed tree remains lit until **Reset goal** is pressed.

**Auto-reset:** the completed tree remains lit for 10 seconds, then the same goal starts again. Extra gifts and gifts received during that pause carry into the next goal. Manual reset intentionally clears the current count and any queued extra gifts.

**Try the lights** previews 0%, 25%, 50%, 75%, or 100% only inside the dashboard. It never changes the actual gift count or the stream source. Click **Back to live view** when finished previewing.

The current goal, count, text settings, and recent gift receipt ledger are saved on the PC between app launches. Repeated combo notifications are credited as positive increments, with duplicate receipts ignored when the provider supplies identifying information.

## Optional text

Turn the text switch on to show a line such as **250 more Roses to light the tree**. It updates with the selected gift and remaining quantity and reads **Tree fully lit!** at completion.

Font choices: Clean, Rounded, Elegant, and Bold. Color choices: White, Warm gold, Red, Icy blue, plus a custom color picker. Text size can also be adjusted. Style changes apply immediately without resetting the count.

## Gift catalog

Gifts are sorted by coin cost, lowest first, with names breaking ties. Search narrows the dropdown by gift name.

The app fetches the creator's current room catalog after connecting, refreshes an overdue catalog when opened, checks for a daily refresh while running, and offers **Refresh gifts now**. It retains the last successful catalog when TikTok is unavailable. A Rose-only starter list is clearly labeled until the first successful catalog fetch. Some refreshes need the creator to be LIVE; the app reports this instead of inventing available gifts.

## Connection and hosting

The Windows app receives gifts directly through the community TikTok-Live-Connector library. That library uses Euler Stream for connection signing. If the connection asks for a key, the creator can supply her own Euler Stream key under **Connection options**. The desktop app encrypts that key using the Windows account's credential protection. It does not request a TikTok password or enable authenticated TikTok session forwarding.

The permanent capture page runs as its own service in Manda's Render account, as requested. The app comes configured for that source. No separate domain or hosting setup is needed by the creator. The public capture service exposes no dashboard or goal-reset controls; the app sends only the selected goal's visual state through its dedicated write credential. It contains no Render account API key or credentials for Manda's other overlays.

The capture service uses Render's free compute plan. It can take time to wake after being idle. Open the app before starting the stream and wait for **Ready**; **Retry connection** requests another check if necessary. Local counts remain saved during a temporary capture outage and synchronize once the connection recovers.

Relevant connection documentation:

- [TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector)
- [Euler Stream library connection requirements](https://www.eulerstream.com/docs/libraries)
- [Render free services](https://render.com/docs/free)

## Development and verification

Requires Node.js 22 or later. Install dependencies with `npm ci` and run `npm test`.

The private `private/runtime-config.json` file supplies `{ "baseUrl": "https://your-capture.onrender.com", "writeKey": "..." }`. It is excluded from Git. The matching capture service receives `CAPTURE_WRITE_KEY` through Render environment variables. Never put the private runtime configuration in the public repository.

- `npm start`: desktop app.
- `npm run dev:server`: local browser development; its connection key is memory-only.
- `npm run package:win`: Windows portable EXE and ZIP.
- `node capture/relay.mjs`: hosted capture server, using `PORT` and `CAPTURE_WRITE_KEY`.

The Windows Actions smoke check uses a synthetic configuration and `TWINKLE_SMOKE_TEST=1`, which prevents any LIVE or hosted connection. It validates native app startup and read-only local capture resources. Live gift processing is verified with isolated packet fixtures; the first real TikTok gift check must occur during the creator's LIVE.
