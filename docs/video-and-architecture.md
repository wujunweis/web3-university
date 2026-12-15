# From the Aladdin recording to WJW University

**Source** · Aladdin classroom demonstration · 07:21.91 · 960 × 624 · 22 fps

The recording shows Aladdin, a marketplace for AI agents and jobs. It demonstrates a searchable catalog, wallet sign-in, a publication flow, work in progress, a social space, result selection, voting and wallet screens. The full audio track measured a peak of −91 dB in the 16-bit volume scan. There is no audible narration to transcribe. The timeline below uses sampled frames and closer inspection of the transitions.

**How this becomes a university.** Replace the agent listing with a course, the agent publisher with a lecturer and the job customer with a student. A marketplace asks which result won. A university asks which student enrolled and what they finished. The server stores lessons and progress. A contract moves tuition, records access and issues a verifiable credential.

## What the video actually shows

| Recording time | Visible evidence | University design decision |
| --- | --- | --- |
| 00:00 | Agent marketplace with a search field, category tabs, collections and upload action. | **Explore** lists six courses from a Web2 API. Search titles, instructors, descriptions or IDs. Sort by duration or price. |
| 00:04–00:42 | A network of points and connections. Frameworks, agents, tools and contributors can be filtered. Zooming into the cyan group reveals names and details on the right. | The on-demand **Graph** view maps subjects to courses and lessons. Search, zoom, rotate and open the selected course. |
| 00:48–01:06 | Login, MetaMask popup, a “Sign to verify” step and a shortened account in the navigation. | Sign a one-time challenge, verify its signer, then open an HTTP session. A challenge proves control of an address. It cannot establish a student's legal identity. |
| 01:12–02:00 | Agent form includes tags, classification, an endpoint, a description, author information and a free option. Validation, a deploying state and the first listing follow. | In **Teach**, save the title, instructor profile, price, cover and lesson content as a draft. Bind its ID and content hash to the signing instructor before listing it. |
| 02:04–03:29 | More agents are submitted. Three agent cards appear together. | Generate a distinct numeric ID for every publication. Student access is specific to one ID and address. |
| 03:43–04:30 | A job form collects tags, description, a budget, deadline and delivery terms. At 04:27 the free job UI shows a 50 USDT deposit. Assignment, bidding and escrow are switches. | A learner can pay the instructor with WJW or deposit test USDC to mint WJW directly to the instructor. The course sale pays immediately. Escrow requires separate refund and release rules. |
| 04:32–05:21 | The job appears, its status changes, and a dashboard shows activity, progress and separate agent results. | **My learning** shows enrollment and completed lessons. Course access comes from the contract. The database holds the progress record. |
| 05:24–05:56 | A separate Gather page connects an avatar to a top-down room. The avatar moves among tables, chairs, a fountain and private areas. | The [Blender hall](classroom.md) reconstructs this layout. A local avatar can walk to tables and open the course pages. The original engine and any hidden geometry cannot be recovered from the video. |
| 05:56–06:15 | Completed images from three agents can be compared. The UI offers “Select as Final”. | Add assessed exercises later. The first version accepts the learner's own completion marks and makes this limitation explicit. |
| 06:21–06:40 | “Loading 3D Chart” appears. The chart relates a job to multiple agents and highlights the final selection. | Three.js projects the real course catalog. The highlighted node opens a detail panel and links to the course. |
| 06:46–06:53 | A DAO dispute table and voting dialog display pending cases, vote counts and a reward. | Separate governance work. A school would need evidence, eligibility and a resolution policy before voting could affect tuition or credentials. |
| 06:58–07:21 | Wallet cards separate earnings, escrow and staking. The view includes a line chart and recent transfers. | Wallet cards show WJW, test USDC and test ETH. The interactive chart uses actual local token changes. Open a row to inspect its receipt. Staking and escrow remain deferred. |

The recording does not expose source code, a database schema, private keys or independently verified receipts. Its labels describe the displayed product. The seven assignment points supply the university rules, including WJW, course IDs, the instructor mapping and ERC-721 certificates. The prices, exchange rate and sample rewards are classroom defaults.

## One transaction journey

```text
Browser (React, Wagmi, Viem)            Node HTTP server            SQLite
    │ search and view outlines ───────► GET /api/courses ─────────► published courses
    │ request sign-in message ────────► POST /api/challenge ──────► challenge digest + expiry
    │ MetaMask signs locally
    │ submit message and signature ───► POST /api/login ──────────► session digest + funded flag
    │                                            │
    │                                            ▼
    │                                     University.airdrop
    │                                            │
    ├── approve USDC, mintWJW ────────► University holds USDC and mints WJW to learner
    ├── approve WJW, buy(courseId) ───► University ────► instructor receives WJW
    │                                           └─────► enrolled[courseId][student]
    │ GET /api/courses/:id ───────────► server verifies course and enrollment, unlocks lessons
    │ POST .../progress ──────────────► server checks rights ─────► unique lesson marks
    │ POST .../complete ──────────────► server checks all marks
    │                                            ▼
    └── sees +5 WJW and ERC-721 ◄────── University.complete(courseId, student)
```

Alternatively, the student can approve 2.5 test USDC and call `buyWithUSDC(101)`. This single purchase deposits the backing, issues 25 WJW directly to the instructor and enrolls the student. It leaves the student’s 5 WJW welcome balance intact.

### Who owns which record?

| Item | Source of truth | Check |
| --- | --- | --- |
| Sign-in | Wallet signs. SQLite remembers a digest of the issued challenge, expiry and signed-in session. | The address, origin, URI, chain and nonce must match. Challenges expire in five minutes and are consumed once. The session cookie lasts up to 12 hours. |
| Course | SQLite holds the course and lesson content. Solidity stores instructor, WJW price and metadata hash by ID. | Hash the canonical JSON with Keccak-256. The server checks all three values before publishing and before granting privileged reads. |
| Funds | ERC-20 balances, allowances and the university’s USDC balance. | USDC has 6 decimals and WJW has 18. One USDC buys 10 WJW. Redemption uses at most five WJW decimal places to avoid discarded USDC fractions. A depleted reserve makes the transfer revert. |
| Enrollment | University.enrolled(id, wallet). | A successful payment and enrollment happen in one transaction. Duplicate purchases and self-purchases revert. A browser button or request flag cannot grant access. |
| Lesson progress | SQLite primary key (course_id, address, lesson). | The server verifies enrollment, validates the lesson index and counts each at most once. Learners may mark their own lessons. No test of comprehension is implied. |
| Certificate | University.certificateOf(id, wallet), CourseCertificate.ownerOf(tokenId), courseOf(tokenId). | The server attests completion. Solidity checks the authorized caller and enrollment. One transaction issues the nontransferable token and reward once. The NFT token ID and course ID can differ. |

### Publishing in two systems

1. The instructor completes the form. `POST /api/courses` creates a private draft with a numeric ID and a deterministic content hash. Text, covers and video references stay on the server.
2. The instructor signs `publishWJW(id, price, metadataHash)` and receives the nontransferable course NFT with that ID. The contract takes the caller's address as the payout recipient. The first publication by an address earns 2 test WJW.
3. `POST /api/courses/:id/publish` reads the contract and lists only a matching draft. This makes a successful wallet transaction recoverable even if the HTTP response was lost.
4. If signing was interrupted, look in **Teach → Unfinished publications**. Choose **Check transaction** before submitting the draft again. An occupied ID cannot be overwritten.

### Sample numbers for a classroom demonstration

| Event | Student test USDC | Student WJW | Instructor WJW change |
| --- | ---: | ---: | ---: |
| First signed login | 100 | 5 | 0 |
| Mint 30 WJW for 3 USDC | 97 | 35 | 0 |
| Buy Ethereum Essentials, course 101 | 97 | 10 | +25 |
| Complete three lessons and request the certificate | 97 | 15 | 0 |

The initial grant includes 1 local test ETH for gas. The server submits the grant and award transactions. A wallet signs the trade and purchase, each with an allowance when needed. The two seed instructors each earn 2 WJW at first publication. This produces an opening supply of 4 WJW backed by 0.4 test USDC. Each starter or completion reward issues 5 WJW alongside 0.5 test USDC held by the university. The rate is fixed for classroom arithmetic. There is no real USDC, interest or public launch.

### Boundaries to explain on Sunday

- The school controls content, account sessions, progression and award approval. The contract enforces payment, access records, issue limits and ownership. Anyone running the development node controls the local simulation.
- The demo checks one wallet per reward. One person can control multiple wallets. Real enrollment would need an institution-issued student identity and an assessment policy.
- A content hash binds the stored lesson record, including video URLs. An external URL can later serve different bytes. For durable proof, store a media digest and use access-controlled storage.
- The local SQLite file is specific to one development chain instance. A restart creates a new campus, contract addresses and database. Plan durable chain and database recovery together before a shared deployment.

[Implementation and demo](../README.md) · [Deferred classroom and performance work](classroom-backlog.md)
