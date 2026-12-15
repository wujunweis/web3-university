# Next stages for WJW University

[The single-user classroom](classroom.md) includes a Blender model, a flat fallback, keyboard and tap navigation, interactive tables, five viewpoints, a course list and a course graph. A separate wallet dashboard reads local transactions. Keep the catalog and course pages independently usable.

## Classroom work in build order

| State | Stage | Remaining work or check |
| --- | --- | --- |
| Available | **01 · Classroom access** | Guests can explore. Continue enforcing paid lesson access through the API. |
| Available | **02 · Three.js** | Classroom and graph load on demand. The room falls back to an image and course list when WebGL is unavailable. |
| Available | **03 · Blender model** | The room has 20 interaction areas, a library, animated guides, a painted mural and five working fountains. Replace inferred areas if more footage becomes available. |
| Next | **04 · Performance** | Measure memory and timing on a phone and a laptop, then evaluate level of detail and compression. |
| [ ] | **05 · Avatars and presence** | Add seated poses and shared occupancy to the walking avatar. Issue short-lived room tickets from the existing authenticated session after an enrollment check. Sync positions and seat assignments over WebSockets. Verify two tabs cannot take one seat, and a reconnect releases stale occupancy. Keep movement off-chain. |
| [ ] | **06 · Teaching tools** | Reuse the protected lesson video on the screen. Synchronize play and pause only for the instructor. Add captions, a regular HTML player and an accessible keyboard shortcut for leaving. A reconnect should restore the current slide and video time. |
| [ ] | **07 · Social rooms** | Prototype opt-in audio with explicit mute, leave and permission-denied states. Then add private tables, moderation and a small-room WebRTC trial. Verify that leaving a room stops media capture. The reference is the Gather scene at 05:24–05:56. |
| [ ] | **08 · Learning graph** | Add instructor-authored prerequisites to the existing course graph. Test a dense example with the layout calculations in a worker. |
| [ ] | **09 · Performance and recovery** | Confirm the catalog downloads no room code, textures or models. Stop animation on a hidden tab. Release renderers, materials, event listeners and sockets on exit. Cycle the room ten times and check for growing GPU or JS memory. |

### Proposed budgets for the first 3D prototype

The room assets load only when the classroom opens. The following targets still need device testing.

- Keep the initial compressed room and model download under 5 MB. Load extra avatars and high-resolution textures on demand.
- Aim for at least 30 fps on a named midrange phone and 55 fps on the test laptop during ordinary movement. Record the device, resolution, frame-time percentiles and number of participants.
- Provide a lower-quality mode with capped pixel ratio, baked light, reduced shadows and fewer avatars. Preserve access to the course if the scene fails.
- No wallet signatures for moving, entering a private discussion, or watching a lesson. Enforce enrollment on the server before sharing protected lesson content.

## Later product decisions

- [ ] **Media library** · Add direct large-video upload, private object storage, transcoding, expiring playback links and content digests. The current form accepts a cover image and a direct video URL.
- [ ] **Course assessment** · Replace completion by self-report with quizzes or teacher review. Define pass scores, retries, appeals and credential corrections before real certificates.
- [ ] **Economics** · The university supports immediate WJW minting and redemption at 10 WJW per test USDC. If “deposit” means locking a participant's WJW, decide withdrawal timing, ownership, solvency and whether any rewards are funded. Keep a staking ledger separate from exchange reserves. No yield has been promised.
- [ ] **Escrow and refunds** · Decide when tuition is released, cancellation windows and who arbitrates. The current sale pays the instructor immediately. The 04:27 job deposit in the video is a different product rule.
- [ ] **DAO disputes** · Define voter eligibility, a quorum, deadlines, evidence redaction and executable outcomes before building the 06:46 voting view.
- [ ] **Dashboard at scale** · Replace local log scans with a paginated event index. Reconcile retries and chain resets.
- [ ] **Shared deployment** · Choose the target network explicitly, replace local test grants, protect authority keys, persist chain and metadata together, test backup recovery and arrange independent contract review. Keep the current development node private.
