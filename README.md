# WJW University

A local Web3 university assignment. React, Wagmi and Viem connect a course catalog to a Node HTTP server, a SQLite database and an isolated Solidity deployment. The project uses sample courses and test tokens. It never connects to a public RPC.

- [Timestamped analysis of the 7-minute recording and Web2 + Web3 architecture](docs/video-and-architecture.md)
- [Blender classroom, frame references, controls and receipts](docs/classroom.md)
- [Classroom, model and performance checklist](docs/classroom-backlog.md)

## Start the classroom

Use Node.js 22.19 or later, npm and Chrome. Node 24 is a good fit. From the university directory, install the locked dependencies once and start the app.

```sh
npm install
npm run dev
```

Open [WJW University](http://127.0.0.1:5280) after the terminal prints **WJW University ready**. Use the exact host 127.0.0.1. The startup command builds the client, starts a dedicated loopback Anvil instance, compiles the contracts, creates a fresh deployment and seeds seven WJW courses, including the WJW Token Workshop. It refuses to reuse a node on an occupied port. No manual contract address, ABI, private key or real ETH is needed.

**This is a disposable classroom.** Keep the terminal running through your demonstration. Stopping it ends the local blockchain. On each new launch the database is paired with a new contract address in `.data/<address>.sqlite`. Old database files stay separate. Existing enrollments, balances and certificates are scoped to the previous chain. The app serves a built bundle. After client edits, use `npm run build -- --outDir dist/5280` and reload the browser to keep the current chain.

| Setting | Value |
| --- | --- |
| Browser and API | http://127.0.0.1:5280 |
| University Local RPC | http://127.0.0.1:8546 |
| Chain ID | 1337 |
| Gas | Local test ETH |
| Tuition token | WJW with 18 decimals |
| Backing token | Mock USDC with 6 decimals |
| Instructor record | WJW Course ERC-721, token ID equals course ID |
| Student award | Separate nontransferable certificate ERC-721 |

The RPC is deliberately separate from LuckyDrop. For alternative free local ports, set CAMPUS_PORT and CAMPUS_RPC_PORT before launching. Leave Anvil bound to loopback. Its administrative RPC methods are suitable only for a private classroom simulation.

## WJW workshop

Open **Explore → WJW Token Workshop**. The WJW instructor uses a dedicated local signer. The university deploys the WJW ERC-20 and the teaching NFT collection on startup. The instructor calls `publishWJW` for course #107. Open **Verify on-chain activity** to compare the NFT owner, contract addresses and mint transaction. The server holds the lesson text. The chain holds the instructor, WJW price and content hash.

### Buy with test USDC

1. Open the workshop and connect a fresh demo wallet. Select **Pay 2 USDC**. Review the instructor address and the change from 100 to 98 test USDC.
2. Choose **Confirm purchase**. When needed, the wallet first approves exactly 2 test USDC. The following `buyWithUSDC(107)` transaction deposits 2 USDC into the university, mints 20 WJW directly to the instructor and enrolls the student. A failed purchase reverts all three steps. An earlier approval is a separate transaction.
3. Under **Verify on-chain activity** inspect the payment hash. In **Wallet → Course enrollment** the same hash connects the student payment and instructor credit. The student has 98 USDC and 5 WJW before the completion reward. Test ETH covers gas. The instructor keeps NFT #107.
4. Finish the lessons and claim the student certificate and 5 WJW. Check the certificate owner and course ID.

### Issue tokens or mint a course yourself

- **Wallet → Mint WJW** lets you deposit test USDC for WJW at 1 to 10. Reverse the direction to redeem and burn WJW. The supply and backing come from the local contracts. A fresh student can mint 20 WJW with 2 USDC, then choose **Pay 20 WJW** on the workshop instead of using the automatic USDC conversion.
- In **Teach**, enter an instructor name, a whole-token price and the lesson details. **Mint course NFT** records the connected wallet as the instructor. The displayed name is only a label. The first publication from a wallet also earns 2 WJW.
- Keep the instructor session open. Use another browser profile with a separate wallet to buy this course. Check **Wallet → Tuition received** as the instructor. The receipt shares the student's enrollment transaction hash. Use **Wallet → Mint WJW → Reverse swap** to redeem the proceeds.

All WJW amounts in this project represent local test credits. For every 10 WJW issued, the university holds 1 test USDC. Student deposits back purchases and personal mints. The classroom mints additional mock USDC to back its welcome, first-publication and completion rewards. Reloading loses a demo signer, so use MetaMask on the local chain when you need to return to an account.

## Tour the classroom

![Animated WJW lettering and fountain captured in the Three.js classroom](docs/classroom-tour.webp)

Open **Classroom** and try **Full window**. Use **Jump to** to visit the four camera positions from the video or **Art wall** for a close view of the spray painting and animated courtyard fountain. The top-right control pauses or resumes the animation. Click or tap to walk. At a study table, press X or select the prompt to open the course. Try **Angle view** and **Overview** to inspect the 3D model. Press Escape to exit full window. **Graph** shows the same courses as a searchable network of topics and lessons.

Blender is optional. The [editable model](models/StudyHall.blend) and [browser asset](public/models/classroom.glb) are included. The room works in a single browser, and no wallet is needed for movement. For an upgrade from an older running server that lacks GLB support, keep the current server alive until you finish that session. Launch the updated server for native GLB delivery.

## Sunday walkthrough

1. Open **Explore**. Search for **101** or **Ethereum Essentials**. View the syllabus and expand **On-chain course record**. The lesson content stays locked.
2. Choose **Connect wallet**. **Try demo wallet** creates a temporary in-memory signer. It signs the real local challenge and test transactions. A reload or disconnect loses this demo account. For a reusable address, choose **Connect MetaMask**, check the network settings above and review the one-time login message. If another local network already uses 1337, verify that MetaMask is using this RPC.
3. Check the starter balance of **100 test USDC, 5 WJW and 1 test ETH**. Choose **Mint WJW**. The suggested 2 USDC covers the 20 WJW shortfall. For this example, change it to **3** USDC and select **Mint WJW**. The resulting wallet holds 35 WJW and 97 test USDC. The reverse arrow lets you redeem WJW for its test USDC backing. A trade or purchase can require a separate token allowance.
4. Choose **Pay 25 WJW** and **Confirm purchase**. Payment to the listed instructor and enrollment happen in the same transaction. Open the first video and mark each of the three lessons complete.
5. Choose **Claim certificate**. The server verifies the lesson marks and requests an on-chain award. Check the token number and owner under **Verify on University Local**. Open **My learning** and the wallet menu. The wallet should show 15 WJW, 97 test USDC and the recent transfers. Gas use varies. Choose **Wallet** in the top navigation and open the course enrollment receipt. The instructor can see the same tuition payment as an incoming transfer.
6. Try **Teach**. Enter a title, instructor name, price and description. Select an illustration or upload a cover. Add one or more lessons with text, a direct video URL or both. **Mint course NFT** saves a private draft, requests an on-chain publication and verifies the result. The first publication earns 2 WJW. If interrupted, choose **Check transaction** under unfinished publications before retrying.
7. Use another browser profile or a different signed-in account to enroll in the new course. The instructor cannot purchase their own course. You can show where the WJW went by reconnecting the original instructor address and opening the wallet.

## Project map

| Component | Responsibility |
| --- | --- |
| [Client](src/App.tsx) and [wallet](src/wallet.tsx) | Course views, authentication, network checks, token allowances, swaps and purchases |
| [Classroom](src/Classroom.tsx), [3D scene](src/roomScene.ts) and [graph](src/CourseGraph.tsx) | Optional interactive views loaded on demand |
| [Wallet dashboard](src/WalletDashboard.tsx) | Asset cards, event history, balance graph and transaction receipts |
| [Teaching studio](src/Studio.tsx) and [course page](src/CoursePage.tsx) | Lesson editor, recoverable publication, gated player, progress and certificate |
| [Server](server/api.mjs) and [authentication](server/auth.mjs) | SQLite, signed challenges, private sessions, enrollment checks and video ranges |
| [Seed data](server/seed.mjs) and [local videos](media/) | Six courses share a teaching wallet. The WJW workshop uses its own instructor address. |
| [WJW course ledger](src/Wjw.tsx) | Ownership, token supply, deposits, course publication and payment events |
| [University.sol](contracts/University.sol) | Course registry, enrollment, starter grant and one-time completion rewards |
| [Tokens.sol](contracts/Tokens.sol) | Mock USDC, WJW, instructor course NFTs and student certificates |
| [Startup](scripts/start.mjs) and [chain adapter](server/chain.mjs) | Isolated node, local-only deployment, seed records and authority transactions |

## Verification

```sh
npm run build
npm test
npm run test:e2e
```

The build includes strict TypeScript checking. The Node suite uses isolated SQLite and Anvil fixtures. The Chrome suite starts separate services on 5287 and 8557 and uses a disposable wallet. Chrome must be installed. No existing wallet or RPC is required. An optional CAMPUS_PREVIEWS directory enables screenshots during the browser run.

## Scope

This prototype trusts student completion marks and a central server's attestation. A wallet signature proves control of an address. A formal university would also need identity checks, an assessment policy, persistent infrastructure and a credential correction process. Uploaded covers are limited to 1 MiB. Seed videos are access-controlled by the API. External video links follow the access rules of their host. The university holds test USDC for the WJW in circulation. Staking, interest, refunds, multiplayer presence and live audio or video calls are deferred.
