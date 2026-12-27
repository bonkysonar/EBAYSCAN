# Private vinyl hunt

In the hosted app, open **Retail arbitrage → Link hunt.json**. Paste `%USERPROFILE%\RecordScanner\hunt.json` into the Windows **File name** field and choose **Open**. Chrome blocks files in AppData. The installer creates this copy and the existing worker updates it after each successful render, feed refresh, browser capture and price check. Only the finished hunt snapshot goes in this folder. The ledger, configuration and worker stay in their original locations.

Open the installed Hunt.html in the local RecordScanner hunt folder. Reload it for a new snapshot. It is a private buying worksheet with a separate list of recent leads. No orders, public uploads, changes to the Scanner page or changes to the daily supervisor.

## Running and testing

- Run `node --test scripts/hunt/check.mjs` for offline checks and `npm test` and `npm run build` for project checks.
- Run `./scripts/hunt/install.ps1` from PowerShell with the project dependencies installed. It bundles the worker and refreshes the template only after locating the private inputs. Supply -History or -Ledger for a different phase-one JSON or eBay API export. Add -Schedule to install or replace only the matching local feed task. The task runs twice an hour from 6 AM through 9:30 PM local time while signed in. No wake timers or retry cascade.
- Run the installed worker from PowerShell with these commands.

~~~powershell
$hunt = Join-Path $env:LOCALAPPDATA 'RecordScanner\hunt'
node "$hunt\hunt.mjs" plan
node "$hunt\hunt.mjs" refresh
node "$hunt\hunt.mjs" render
Get-ScheduledTaskInfo -TaskName 'Record Scanner - Daytime vinyl feeds'
~~~

The combined vinyl automation checks the installed plan every two hours from 6:30 AM through 10:30 PM Pacific. See [the operating guide](../../DAILY_RETAIL_OPERATIONS.md). Its browser needs the personal Chrome profile available. It writes actual visible observations through capture on UTF-8 stdin. Each page has query, url, capturedAt, status and links with text and url. Google reads merge into the daily worker’s existing browser-web-discovery.json format for 24 hours. Reddit stays in the private hunt. Prices accepts up to four visible retail checks for pending URLs with url, price or null, and checkedAt. Never put credentials, purchase history or private account URLs into these documents.

The browser and feed workers share an exclusive local writer with a finite deadline and no self-invocation. A failed feed records its own status. Repeated sightings preserve the original date. The board drops stale, withdrawn or expired offers and keeps product leads separate from site-wide links. Check the last 160 passes in observations.json and the latest view in hunt.json. The Windows feed refresh is separate from the combined Codex schedule. Pausing the combined schedule also pauses morning research, recovery and the trial review.

## Data and assumptions

targets.mjs uses the private phase-one title mapping and rereads the local eBay ledger each pass. Identical mapped listing titles are pooled, including earlier stock and later sales. A new title or renamed edition needs a refreshed mapping. This measures elapsed days from the first historical sale in the available ledger. It does not know the original listing date, time out of stock or live inventory.

Each eligible sale has a distinct record key, USD item value, retained units and no refund. Customer shipping is counted once. Selling fees and ads use the higher of actual attributable amounts and the project allowance. The calculator floors to a quarter dollar after enforcing the fast-turn return thresholds and price gap. Do not treat a historical ceiling as fresh market evidence. Exact edition, qualifying annual demand, recent sales, supply and checkout verification remain required. On-hand counts and cart edits in the HTML are temporary.
