// Only the workshop uses a dedicated instructor wallet.
export const workshopId = 107

function course(id, title, category, level, instructor, price, art, description, outline) {
  return {
    id, title, category, level, instructor, price, currency: 'WJW', cover: '/images/' + art + '.svg', description,
    lessons: outline.map(([title, minutes, text], i) => ({
      title, minutes, text, ...(i === 0 ? { video: '/api/media/' + art + '.mp4' } : {}),
    })),
  }
}

export const seeds = [
  course(101, 'Ethereum Essentials', 'Foundations', 'Beginner', 'Maya Chen', 25, 'ether',
    'Follow a transaction from your wallet to a block, then read your course purchase on the local chain.', [
      ['Accounts and addresses', 4, 'A wallet signs messages for an account. Its address is public. The key that authorizes actions stays in the wallet.\n\nOpen the wallet menu. Compare your address to the instructor address on the course. One represents the buyer and one the recipient of the tuition. The university contract records which buyer has access.'],
      ['A signature or a transaction?', 5, 'Signing in signs a short-lived message that the server checks once. Buying this course changed contract state. That required a transaction and local gas.\n\nLook at your receipt. You paid 25 WJW or 2.5 test USDC. The instructor received 25 WJW either way. Gas is accounted for separately in test ETH.'],
      ['Read a receipt', 6, 'A transaction hash identifies a submitted call. A successful receipt tells you the network executed it. To check the result, read enrolled(101, yourAddress) on the university contract.\n\nComplete the lesson and claim a certificate. Compare the certificate token ID with the course ID. They name different records.'],
    ]),
  course(102, 'Solidity by Example', 'Development', 'Intermediate', 'Leo Park', 40, 'code',
    'Build the mental model behind our Solidity course registry, from a mapping to a verified sale.', [
      ['A registry in storage', 6, 'The registry maps each numeric ID to a course. Every entry holds the instructor address, tuition in the smallest WJW unit, and a content hash.\n\nSketch the record for this course. Why would putting the entire lesson video in a storage slot make a poor fit?'],
      ['Who can change a record?', 8, 'In publishWJW, msg.sender becomes the instructor and receives the course NFT. A second publication using the same ID reverts. The caller of buy or buyWithUSDC becomes the learner and cannot be the instructor.\n\nTrace which address signs each call. Identify the check that keeps a learner from receiving two certificates for a single course.'],
      ['An atomic purchase', 7, 'The contract marks enrollment and calls transferFrom in the same transaction. A failed token transfer reverts the state change, leaving the student unenrolled.\n\nCompare that with the web database. The database reads the enrollment result before returning protected content.'],
    ]),
  course(103, 'DeFi and Token Swaps', 'DeFi', 'Beginner', 'Iris Bell', 30, 'swap',
    'Trace a deposit and redemption, check the backing for WJW, and calculate token amounts with different decimals.', [
      ['Mint and redeem', 5, 'When you deposit test USDC, the university holds it and mints WJW for your wallet. Redeeming burns WJW and releases the corresponding test USDC.\n\nPreview a deposit of 3 USDC. At the classroom rate, the university issues 30 WJW.'],
      ['Decimals and allowance', 6, 'USDC stores six decimal places. WJW stores eighteen. Convert human quantities into integer units before sending a transaction. The university needs an allowance to transfer your test USDC.\n\nPredict the integer amount for 1.5 USDC. The answer is 1,500,000 base units.'],
      ['A fixed quote', 5, 'Each test USDC held as backing covers 10 WJW. Compare the issued supply and the university balance in the wallet.\n\nWork out the two balance changes when a learner redeems 7 WJW. The university burns 7 WJW and sends 0.7 test USDC.'],
    ]),
  course(104, 'NFTs and Digital Ownership', 'Foundations', 'Beginner', 'Tara Morgan', 15, 'nft',
    'Explore unique token IDs, ownership lookups, and the course credentials issued by this university.', [
      ['An identity for each token', 4, 'A certificate is identified by a chain, a collection address, and a token ID. Different collections can both issue token number one.\n\nFind the certificate contract in your wallet details. After completing this course, pair that address with your certificate ID.'],
      ['Verify a credential', 6, 'The university records certificateOf(courseId, student). A verifier can also ask the certificate contract for ownerOf(tokenId). Both reads should point to the same learner.\n\nHere a credential stays with its original owner. Try explaining why a transferable course credential would be confusing.'],
    ]),
  course(105, 'Building a Wallet Login', 'Development', 'Intermediate', 'Noah Li', 35, 'lock',
    'Connect a wallet to a database session with a signed challenge and a single-use nonce.', [
      ['The challenge', 5, 'The server prepares a short message naming the site, address, local network and an expiring nonce. The wallet signs the message and the server checks the signer.\n\nMap the three steps to the challenge, login and session requests in this project.'],
      ['Server sessions', 7, 'A verified signature creates a session associated with one wallet. The browser sends its cookie on later requests. The server consumes the challenge and checks the session before sharing a lesson.\n\nWhat should happen if a signed message is submitted again? The used nonce must fail validation.'],
    ]),
  course(106, 'Designing Token Rewards', 'DeFi', 'Advanced', 'Sofia Lane', 50, 'token',
    'Model issuance, enrollment payments and completion rewards as separate entries in a token ledger.', [
      ['Follow the supply', 7, 'A welcome grant and a completion award each create 5 WJW backed by 0.5 new test USDC. Paying tuition in WJW transfers existing tokens to an instructor. Paying in test USDC backs newly issued WJW for the instructor.\n\nList the changes to token supply and to your own balance after each action. Which of these transactions leaves the total supply unchanged?'],
      ['Count once', 8, 'The contract stores a completion ID for each course and learner pair. Once that field is set, a second completion request cannot create another reward.\n\nExplain why this does not prevent someone from using several wallets. Identify one additional check a real school could use.'],
    ]),
  {
    id: workshopId, title: 'WJW Token Workshop', instructor: 'WJW', currency: 'WJW', price: 20,
    category: 'DeFi', level: 'Beginner', cover: '/images/wjw.svg',
    description: 'Follow a test USDC payment from the student wallet to the WJW instructor. Inspect the course NFT, token issuance and enrollment receipt.',
    lessons: [
      { title: 'Who owns the course?', minutes: 3,
        text: 'Open the course record below. The owner of teaching token #107 is the wallet that published the course. The course ID also points to a price and a hash of the lesson material. The university server keeps the actual lessons in its database.\n\nCompare the instructor address in the record with the recipient shown on the tuition receipt.' },
      { title: 'Follow the 2 USDC', minutes: 4,
        text: 'In the wallet, open Course enrollment. If you paid with USDC, the university collected 2 test USDC as backing and issued 20 WJW directly to the instructor in the same transaction. Your wallet never needed to hold WJW.\n\nIf you paid with WJW, 20 existing tokens went to the instructor. Check which token your wallet spent and how much the instructor received.' },
      { title: 'From credit to certificate', minutes: 3,
        text: 'A holder can redeem 10 WJW for 1 test USDC. Redeeming burns the WJW and releases its backing. This is separate from the course NFT owned by the instructor.\n\nMark this lesson complete and claim your own completion certificate. Check that its owner is your wallet and its course ID is 107.' },
    ],
  },
]
