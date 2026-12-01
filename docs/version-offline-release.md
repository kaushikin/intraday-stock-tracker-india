# Version and offline status — 0.1.1

The authenticated workspace header displays the package version and the first seven characters of the build's Git commit. The full revision is in the label's title. Vercel's commit metadata is preferred; local builds use the checkout's HEAD. Missing metadata is labelled unavailable. Only these two public metadata values are exposed by the build configuration.

A shared, sticky offline alert now appears immediately when the browser reports offline, including before any quote has loaded. It also checks the initial connection state and refreshes that state on focus/visibility return. Reconnecting removes the alert; the existing data-age and fresh-review guards continue to decide whether a plan can be saved. Being online is not presented as proof that the broker feed is healthy.

The alert does not poll, fetch, write storage or alter the trading rules. No journal schemas, review lists, stored records, fees or commodity workflows are migrated. The existing service-worker strategy is unchanged.

Regression coverage checks initial offline state, online/offline transitions, missed events on resume, no added network calls or storage changes, and version/revision rendering. Production verification should confirm the header's short revision matches the deployed commit, emulate offline on the empty CE/PE page, restore connectivity and compare journal/review storage before and after.

Rollback reference: `a277be9532a29c1824963de9bb09344067793018`. Returning to that deployment changes the UI only; browser storage must not be cleared. Live Angel-terminal price/candle verification remains a separate pending task.
