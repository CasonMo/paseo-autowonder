# AutoWonder Workbench

AutoWonder Workbench brings AutoWonder into Paseo. It covers workitems, digital workers, SDLC flows, squads, repositories and their relations, skills and capability categories, scheduled tasks, executors, memories, execution records, notifications, risk signals, workitem documents, and a dynamic console for every MCP tool.

## Setup

Add the AutoWonder MCP URL in the plugin settings. The URL normally contains a personal access token, so it is stored only in the daemon's plugin settings. The Open in AutoWonder action derives the web URL from the MCP URL; for internal or standalone deployments, set the optional web root such as `http://autowonder.example.com:7001`. It uses only the origin, deployment path, and `/workitems/<id>` route, never the MCP token. An optional polling interval controls background workitem change checks; set it to 0 to disable polling.

The interface is available in English and Simplified Chinese. It follows the Paseo app language by default; the language can also be set explicitly in the plugin settings.

The risk radar is enabled by default and can be turned off in settings. Document downloads require the AutoWonder CLI. The plugin asks for confirmation before it downloads the CLI from npm with `npx`; declining leaves the CLI uninstalled. A temporary download token is minted by AutoWonder MCP, used only for the requested command, and is not written to disk. The CLI writes downloads under local plugin data.

## Capabilities

- Navigation shell with grouped desktop navigation, a narrow-screen menu that reaches all 15 modules, searchable workspace switching, a single-layer header with connection state, and full-screen detail surfaces on narrow screens.
- Workitem default view with board/list switching (list by default on narrow screens), debounced search, common personal scopes, filter count and removable active conditions, one-click clear, collapsible risk radar, type/status filters, optional canceled column, per-status loading with individual retry, deduplication by newest version, and the documented 100-per-status cap.
- Workitem detail split into Overview & actions, Discussion, Delivery, and Documents. All existing operations remain: status transitions, assignment, Markdown comments with mentions, editing, pause/resume, delivery recovery and restart records, delivery control, document preview/download/delete, and Open in AutoWonder. Switching tabs keeps an unsent discussion draft.
- Notification center filtered by unread or all. Opening the workbench or a notification no longer clears unread notifications implicitly; read state changes only from explicit actions. Deep links to workitems cancel stale in-flight requests and can retry failures; clicking a popover notification opens that specific workitem.
- Overview cards drill into the matching module and pre-filter workitems by status; recent workitems open their details directly.
- Execution monitoring pins a fresh query window on every manual or automatic refresh, shares that window across cursor pages of one round, lets metric cards apply filters, offers pause only for active dispatches, groups low-frequency actions under an inline More toggle, and supports search and level filtering for activities, traces, and diagnostics.
- Scheduled task run-level pause, resume, and cancel use the selected run's own version, disable when it is unavailable, allow refreshing the run, and require confirmation for cancel.
- Unified list/detail/pagination experience for digital workers, squads, executors, SDLCs, repositories and Repo Map, skills and categories, scheduled tasks, and memories, including version filtering, squad member and executor filters, platform skill search, collapsible SDLC steps, status-template lookup, collapsible long values, and loading/empty/error/retry states.
- All-tools console generated from MCP `tools/list` with cursor pagination. The form and raw JSON editors share required-field and type validation (integers reject decimals), preserve prefills, unknown keys, and nullable values across switching, prevent duplicate submission, clear destructive confirmations after edits or submission, keep input on errors, and mask sensitive results.
- Settings are grouped into connection, web URL, workitem change notifications, documents & CLI, and interface sections, with retryable connection testing and explicit CLI consent.
- Sensitive values such as executor tokens, CLI tokens, and digital worker environment variables are masked by default, including in resource detail raw JSON.

## Data and permissions

The plugin sends requests only to the configured AutoWonder MCP endpoint. Change polling uses the MCP `COMMENTED` scope, so only workitems you participate in produce notifications. If the user allows document download, it also downloads and runs the AutoWonder CLI from npm for that operation; text previews reuse the same local CLI download path and render the content inside the plugin without sharing it publicly. It does not send telemetry or contact other services.

Local writes stay under `~/.paseo/plugin-data/autowonder-workbench/`. The notification store keeps workitem id, title, status, assignee, change type, and timestamps for at most 14 days or 500 changes; it does not copy workitem bodies. Downloaded documents are written there until the user removes them. The MCP URL and token remain in the daemon's plugin settings. Query cache scopes use the Paseo host id and the active MCP connection with an opaque revision token, never the MCP URL or a URL fingerprint. Only a host or MCP connection change resets the workspace, route, forms, and detail; preference saves (locale, risk radar, polling, CLI consent) keep the scope and preserve drafts and the first document preview. Memory keeps only the current connection URL per host for change detection, and MCP session caches use hashed keys with a bounded size.

## Limitations

The plugin can show only data exposed by the configured MCP endpoint; AutoWonder pages without MCP tools, such as the recycle bin, member management, platform integrations, backups, environment variables, data insights, and audit logs, remain available only in AutoWonder. Workitem lists load at most 100 items per status. Execution monitoring loads at most 500 records per selected time window. The MCP API has no member directory, so assigning a human requires a user ID. Text documents can be previewed in the plugin; binary or oversized documents must be downloaded. Notification history is local and resets when the MCP URL changes. Tool calls that hit an expired MCP session are not replayed automatically; the user can retry explicitly.
