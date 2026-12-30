# How it works

## What gets timed

A run sends five transactions at the same moment, waits until all are confirmed, then sends the next five. Everything is signed before the clock starts. The score is the median wait from sending to confirmation.

On Stellar the page packs up to 100 payments, moves, swaps or mints into one transaction per ledger. The clock for each of them starts when it is made, so the wait to be packed counts too. These transactions are signed during the run.

| Chain | Confirmed means |
|---|---|
| Stellar | The transaction is in a closed ledger, which is also final |
| EVM chains | The first receipt. On rollups that comes from the sequencer. Ethereum needs about 13 more minutes to make a block final |
| Solana | The "confirmed" level |

The picture is drawn in a worker so it can't delay the measuring code. On Base, two runs in the browser gave 202 and 203 ms, and the script without a picture gave 199 ms twice. Your location and the chain's public server change the result.

## Hitting a Stellar ledger

On testnet, a transaction sent up to 3.5 seconds after a ledger closed made the next ledger 6 out of 6 times. Sent at 3.8 seconds or later, it missed 6 out of 6 times.

The app hears about each close 0.1 to 0.6 seconds late, and some ledgers really do close 1 to 2 seconds late. So before the race it watches a few ledgers, works out the 5 second beat, ignores the stragglers and sends 3 seconds after each beat. The run itself starts half a second after a close.

A Stellar run lasts 15 seconds, which covers three ledgers. Without extra key presses that is 83 payments or other actions, sent as 17, 33 and 33.

In ten scripted 10-second runs with 8 payments a second, 54 to 58 of about 74 payments were confirmed in time. When the first payment went out alone, straight away, only 1 of 91 was.

`chase` in [engine.js](../src/chains/engine.js) is the loop. [transaction.js](../src/chains/stellar/transaction.js) and [xdr.js](../src/chains/stellar/xdr.js) build and sign the transactions without the Stellar SDK, because the app needs about ten operations.

| Run | What goes on the ledger |
|---|---|
| Payments | Payments of 0.0000001 XLM |
| Game moves | Data entries with the monster's health |
| Token swaps | Path payments through an XLM/GOLD liquidity pool, there and back |
| NFT mints | Numbered copies of one edition, issued by an account made for the run |

GOLD left over after a swap run is burned. A run of 93 swaps cost the faucet 0.035 test XLM.

On the other chains the five transactions usually land in the same block. The next five wait at least half a second, on Solana 1.5 seconds and on Sei 2, because the free public nodes turn away faster senders.

## Who pays for a run

Every run has its own temporary key, made in the browser. What differs is who puts coins on it.

For a free run the page asks the server, which checks the limit and sends the coins from its faucet. If the gas price rises before the start, the same run can get two more payments without using up another free run. A chain whose faucet holds less than two runs is shown without a free run.

With your own wallet you pick one from a list. wagmi finds the EVM wallets (EIP-6963), and they send the payment themselves. Solana wallets (Wallet Standard) and Stellar wallets only sign, and the page sends the signed transaction to the test network, so it can't go to the wrong one.

An EVM wallet has to be on the test network before it pays. The page asks it to switch, offers to add the network if the wallet doesn't know it, and checks the chain ID again before asking for the payment. If the wallet refuses, the page shows the RPC address, chain ID and coin to type in. Varial has no such request, so the page waits up to three minutes for you to switch it to Test Net. A Stellar account that is new there gets free coins from Friendbot first.

After the run the coins that are left go back to whoever paid.

## The picture

Marks fly in from the right, one per transaction, and stack up into blocks. If the page was hidden for a while, the picture catches up in small steps, so the blocks still stand at the right times. On chains with 3 seconds or more between blocks the open block is a pale wall that grows brick by brick. It turns solid when the block closes, and your payments land on top in red.

## The simulated paid run

You get a bill, approve it in a demo wallet, watch a run and get a receipt. The server reads the main network's gas price and takes coin prices from CoinGecko, then adds an example fee of $0.05. Rollups also charge a small fee for storing data on Ethereum, which the bill leaves out.

The waits copy the usual wait on that chain, or its block time if nobody has done a real run, and vary a little. Nothing is sent or saved.

## After a run

- Point at a block, or tap it, to see the wait and open the transaction.
- "Inside your block" reads the testnet block your transaction landed in. One brick is one transaction, or one operation on Stellar. If up to five are yours, there is one picture. It shows that block, or a recent main network block with your bricks added when the test block has fewer than 10 transactions. With more of yours, a recent main network block is drawn next to it at the same scale.
- The curve is a normal distribution fitted to earlier runs of the same kind on that chain. Below 5 runs you only see the ticks. Waits don't follow a normal distribution exactly, so take it as a rough guide.
- The page lists your own runs from browser storage. A real run that finished is also sent to the server, which looks it up on chain and adds its median to the usual waits.

Keys: left and right change the chain, M is sound, Escape goes back.

## Files

| Folder or file | Job |
|---|---|
| [src/chains/engine.js](../src/chains/engine.js) | Quotes, prepares, races and refunds. Picks the chain code below |
| [evm](../src/chains/evm/), [stellar](../src/chains/stellar/), [solana](../src/chains/solana/) | One folder per kind of chain |
| [list.js](../src/chains/list.js), [actions.js](../src/chains/actions.js) | The chains, and what can be raced on them |
| [src/client/screens](../src/client/screens/) | Start page, funding, race, result, simulated checkout |
| [src/client/stage](../src/client/stage/) | The picture. show.js holds the state, paint.js draws, layout.js has the sizes, wall.js the slow chains |
| [src/client/parts](../src/client/parts/) | Pieces of the result page: block close-up, curve, comparison |
| [src/client/wallets](../src/client/wallets/) | One file per kind of wallet, and stellar-kit.js for the wallets from Stellar Wallets Kit |
| [src/server/routes.js](../src/server/routes.js) | The HTTP API |
| [faucet.js](../src/server/faucet.js), [free-runs.js](../src/server/free-runs.js) | Test coins and who may have them |
| [results.js](../src/server/results.js) | Checks runs on chain and stores them |
| [src/server/mainnet](../src/server/mainnet/) | Main network traffic, live prices, single blocks |

To add an EVM chain, add an entry to `list.js` with `bare: true`. Once its faucet has coins, run `npm run deploy` and remove the flag.
