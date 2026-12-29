# How it works

## What gets timed

Most runs send one transaction, wait until it is confirmed, then send the next. Everything is signed before the clock starts. The score is the median wait from sending to confirmation.

In the many-payments run on Stellar the clock for each payment starts when the payment is made, so the wait to be packed counts too. Those transactions are signed during the run.

| Chain | Confirmed means |
|---|---|
| Stellar | The transaction is in a closed ledger, which is also final |
| EVM chains | The first receipt. On rollups that comes from the sequencer. Ethereum needs about 13 more minutes to make a block final |
| Solana | The "confirmed" level |

The picture is drawn in a worker so it can't delay the measuring code. On Base, two runs in the browser gave 202 and 203 ms, and the script without a picture gave 199 ms twice. Your location and the chain's public server change the result.

## Hitting a Stellar ledger

On testnet, a transaction sent up to 3.5 seconds after a ledger closed made the next ledger 6 out of 6 times. Sent at 3.8 seconds or later, it missed 6 out of 6 times.

The app hears about each close 0.1 to 0.6 seconds late, and some ledgers really do close 1 to 2 seconds late. So before the race it watches a few ledgers, works out the 5 second beat, ignores the stragglers and sends 3 seconds after each beat. The run itself starts half a second after a close.

In ten scripted runs with 8 payments a second, 54 to 58 of about 74 payments were confirmed within the 10 seconds. When the first payment went out alone, straight away, only 1 of 91 was.

`chase` in [engine.js](../src/engine.js) is the loop. [stellar.js](../src/stellar.js) and [xdr.js](../src/xdr.js) build and sign the transactions without the Stellar SDK, because the app needs about ten operations.

| Run | What goes on the ledger |
|---|---|
| Many payments | Up to 100 payments of 0.0000001 XLM in one transaction |
| Send coins | A payment |
| Game move | A data entry with the monster's health |
| Token swap | A path payment through an XLM/GOLD liquidity pool |
| NFT mint | A new asset with a supply of one |

GOLD left over after a swap run is burned, which costs the faucet about 1 test XLM.

## The simulated paid run

You get a bill, approve it in a demo wallet, watch a run and get a receipt. The server reads the main network's gas price and takes coin prices from CoinGecko, then adds an example fee of $0.05. Rollups also charge a small fee for storing data on Ethereum, which the bill leaves out.

The waits copy the usual wait on that chain, or its block time if nobody has done a real run, and vary a little. Nothing is sent or saved.

## After a run

- Point at a block, or tap it, to see the wait and open the transaction.
- "Inside your block" reads the testnet block your transaction landed in. One brick is one transaction, or one operation on Stellar. A recent main network block is drawn next to it at the same scale.
- The curve is a normal distribution fitted to earlier runs of the same kind on that chain. Below 5 runs you only see the ticks. Waits don't follow a normal distribution exactly, so take it as a rough guide.
- The page lists your own runs from browser storage. A real run that finished is also sent to the server, which looks it up on chain and adds its median to the usual waits.

Keys: left and right change the chain, M is sound, Escape goes back.

## Files

| File | Job |
|---|---|
| [engine.js](../src/engine.js) | Quotes, prepares, races and refunds. Picks the chain code below |
| [evm.js](../src/evm.js), [stellar.js](../src/stellar.js), [svm.js](../src/svm.js) | One per kind of chain |
| [chains.js](../src/chains.js), [actions.js](../src/actions.js) | The chains, and what can be raced on them |
| [home-screen.js](../src/home-screen.js), [checkout.js](../src/checkout.js), [fund-screen.js](../src/fund-screen.js), [race-screen.js](../src/race-screen.js), [result-screen.js](../src/result-screen.js) | One per screen |
| [stage.js](../src/stage.js) | The picture. State is in stage-show.js, drawing in stage-paint.js, sizes in stage-layout.js |
| [inside.js](../src/inside.js), [block.js](../src/block.js) | The block close-up |
| [curve.js](../src/curve.js), [compare.js](../src/compare.js) | This run against earlier ones and other chains |
| [routes.js](../server/routes.js) | The HTTP API |
| [faucet.js](../server/faucet.js), [limits.js](../server/limits.js) | Test coins and who may have them |
| [results.js](../server/results.js) | Checks runs on chain and stores them |
| [traffic.js](../server/traffic.js), [price.js](../server/price.js), [block.js](../server/block.js) | Main network traffic, live prices, single blocks |

To add an EVM chain, add an entry to `chains.js` with `bare: true`. Once its faucet has coins, run `npm run deploy` and remove the flag.
