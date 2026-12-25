# Request Verifier architecture

## A request from click to confirmation

The service selects the connected game webview and the single eligible game frame. In compatible frames the game exposes an existing client as `window.axios`. Axios documents its [interceptor API](https://axios-http.com/docs/interceptors). The game's continued exposure and use of that client are undocumented dependencies. Only requests routed through the registered manager can be checked. Neither a script name nor a call stack demonstrates coverage. RV uses `Symbol.for` to guard its own registration. It never searches for a hidden client.

The frame bridge owns registration, identity checks, cancellation and removal. Original configurations, headers, raw bodies, callbacks and cancellation handles stay in the frame. The rules consume validated action fields and read-only game evidence. No alternate client, XHR or Fetch hook, session listener, proxy or preload change takes over if the bridge fails.

For a recognized action the bridge holds the original configuration in the frame. The service evaluates the current account, fleet, inventory and preferences. Relevant actions include sortie departure and advancement, expeditions, ship and equipment disposal, modernization, improvement, quests and item use. Quest claims remain excluded from ship and equipment warnings.

Continue releases that same configuration once after revalidation. Cancel, changed evidence, overlapping decisions and an expired warning reject the pending request. The visible countdown starts when the warning is shown and lasts 30 seconds. The game may need a reload after cancellation. RV never submits a replacement request. Unrelated traffic continues normally.

Poi reports game activity through its [event API](https://dev.poi.moe/docs/api/events). In the [stock XHR implementation](https://github.com/poooi/poi/blob/f7f87338365df508d3ce294de65339a8642fdb51/assets/js/xhr-hack.js), sending precedes the load callback that reports the request. RV uses poi's game events and Redux updates to confirm results, invalidate stale decisions and refresh observations. A reload cannot retract a request that was already sent. Keep one event path through poi's existing resolver.

An unrecognized game API request passes through unchanged. RV logs short endpoint names with a conventional static path shape in the local developer console; nonstandard or variable-looking paths are reported as unclassified. An unfamiliar completed exchange retires its bridge refresh even if its path is unclassified. An unfamiliar exchange never earns permission to replay or alter a request. At port, after the paired reply, RV may continue using Poi's current Redux projection when the previously verified account, master data, fleet roster and owned identities still agree. This does not establish a new ownership baseline or delete saved selections.

During sorties, land-base dispatch is a paired non-ship action. Known battle and ship-update events establish current-visit HP. Unmodeled transitions retain the bound visit but invalidate the previous clearance and damage-control evidence. Redux remains the source of current ship facts; a full matched ship refresh can reestablish HP, while an unverified cache can support an explicit warning but cannot clear an uncertain advance. Later valid lower HP in the same bound roster is included in the warning, with no terminal or damage-control waiver while the evidence conflicts. A verified heavy-damage result cannot be cleared by an unexplained healthier reply at the same visit.

Poi game events do not expose a unique request identifier. RV retains unresolved participating ship and map-information reads across account and sortie resets within the connection. Overlapping or superseded reads can finish but cannot establish fresh evidence; a clean subsequent read can qualify after the outstanding replies drain. Event-map selection changes also invalidate earlier map-information reads. If a reply never arrives, the ambiguity remains and RV withholds automatic clearance. These checks cannot uniquely identify an indistinguishable duplicate delivered during a later otherwise unambiguous request, or a reply from an earlier connection; they are not a general-purpose correlation protocol.

## Lifecycle and ownership

While connected, the renderer schedules one health check at a time, even with the panel closed. It checks the current frame and origin, then asks the bridge to verify the client, manager, methods and exactly one matching handler. Checks normally run one second after registration or the previous successful reply. A missing or late reply triggers loss handling at the two-second deadline. Scheduling delays can extend detection time. Requests can bypass RV before it detects a loss. A game that silently routes requests elsewhere while leaving a healthy client exposed may bypass detection entirely.

On loss the service retires the prompt, warns once and asks the bridge to cancel pending work it still controls. The saved switch stays on. Recovery waits for cleanup and fresh qualification. When the client stays absent, ten retries at 250 ms intervals give way to one retry every five seconds. Store updates and ordinary game events preserve the pending deadline for that frame. A new frame or a readiness event can trigger an earlier check.

Registration and removal each have a five-second reply deadline. A queued registration also expires in the frame. If ownership remains uncertain, RV blocks further registration and asks the player to reload poi. A deadline alone never proves removal. Late replies cannot activate a retired session.

The panel reflects a verified connection immediately. Poi keeps lower-priority notices in history during a warning’s three-second display interval. RV can bring the next scheduled check forward to the end of that interval. It announces recovery once a check started at or after that point succeeds for the same connection. A loss or shutdown retires the pending notice. Recovery applies to subsequent requests only. An earlier action may need to be checked in the game.

The service runs independently of the panel. An unavailable client, ambiguous frame or unsupported host prevents installation. Navigation, account changes and disable invalidate pending work. A failed cleanup leaves the page guard in place to prevent duplicate interception. Removal relies on the manager returning the actual ID and enumerating registrations reliably. If enumeration fails or ownership is ambiguous, reload the affected context before relying on protection.

The functions in `bridge/` are serialized into the game frame with `Function.prototype.toString()`. Keep them self-contained. Compiler helpers and renderer imports are unavailable there. The leveling mask is a separate visual and input overlay. No game or poi source files need editing.

## State and updates

Poi owns the game data. The plugin exports a reducer and selects its display state through poi's extension selector. Only scalar status fields cross that boundary. The verifier keeps account validation, request details, timers and cancellation handles in the service. Existing configuration records remain the source of saved preferences. React owns drafts, focus, filters and expansion. Each editor memoizes its inventory projection against the current account and inventory inputs.

The service keeps one listener each for game requests and responses. The request establishes ordering. The response supplies evidence of the outcome. Separately, the store subscription checks account changes, pending decisions and the latest fleet data even when the editor is closed. A pending decision needs revalidation even if the host reuses object references. Publishing an unchanged status skips dispatch, and the service ignores its own synchronous display update. Closing an editor releases its selectors. Disabling monitoring removes the game listeners and service subscription. Unloading also releases the language listener.

## Future host support

A supported poi interface could replace the bridge if it identifies the action and context before transmission, holds the request through the full visible countdown, then either releases the unchanged original exactly once or cancels it. It must coexist with other plugins and retire pending work on teardown or context change. Compare action coverage, privacy, cancellation, failure handling and recovery against the current implementation before proposing a migration. Post-send events and reloads cannot provide that guarantee.

## Development

Use Node.js 24 or later. From the repository root, run `npm install --prefix tooling --ignore-scripts`, then `npm run build --prefix tooling`, `npm run check --prefix tooling`, `npm run lint --prefix tooling` and `python .github/ci/verify.py`. Run `npm run format --prefix tooling` to format source. The build compiles only JSX views. Keep the frozen style payload byte-stable. The package allowlist excludes development tools, tests and source documentation.
