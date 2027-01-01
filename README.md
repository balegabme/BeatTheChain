# Beat the chain

See how long a blockchain makes you wait. Pick a chain, press start, and your browser sends real transactions on its test network while you watch them land in blocks.

[![A run on Stellar testnet](docs/run.jpg)](https://cdn.jsdelivr.net/gh/balegabme/BeatTheChain@60c3321/docs/demo.mp4)

[Try it live](https://beatthechain.rotaryagency.uk) or [watch the 45 second demo](https://cdn.jsdelivr.net/gh/balegabme/BeatTheChain@60c3321/docs/demo.mp4)

## Why

Chains advertise transactions per second. Users only notice how long their own payment takes, so that's what this measures. It's for developers picking a chain for a payment app or a game.

| Arbitrum | Base   | Optimism | Monad  | Sei    | RISE   | Solana | Stellar | Ethereum |
| -------- | ------ | -------- | ------ | ------ | ------ | ------ | ------- | -------- |
| 0.23 s   | 0.29 s | 0.31 s   | 0.32 s | 0.51 s | 0.52 s | 0.80 s | 4.1 s   | 11.7 s   |

Median wait for one payment on testnet, measured from one laptop. Stellar's time includes the wait to be packed into the next ledger. From sending to confirmation it takes about 2 s.

The page has 17 networks. Ten of them also do game moves, token swaps and NFT mints (no mints on Solana). The other seven only take payments from your own wallet.

## How it works

1. Pick a chain and what to send: payments, game moves, token swaps or NFT mints.
2. The page makes a temporary account. The built-in faucet pays for a free run, or you connect your own wallet.
3. Transactions go out for 10 seconds (15 on Stellar), and each one is timed until it's confirmed. Yours are red, the dark ones are replayed main network traffic.
4. You get your median wait, a link to every transaction, a look inside your block and a comparison with other runs and chains.
5. Leftover coins go back to whoever paid.

Stellar closes a ledger about every 5 seconds and takes one transaction per account in each. So the page collects what you send and packs up to 100 operations into one transaction, timed to make the next ledger. A run puts about 83 payments into three ledgers. Swaps go through a Stellar liquidity pool and NFTs are Stellar assets, all with built-in operations and no contract.

Runs on testnet: [payments](https://stellar.expert/explorer/testnet/tx/2d0be291454c335405eb11c5583ffb66d47c65073dd301027665ce43b375fe9a), [game moves](https://stellar.expert/explorer/testnet/tx/570795a5bdedcb4643e110067b9362d6417dfa6b134dfd44ea9666ca9d0ff862), [swaps](https://stellar.expert/explorer/testnet/tx/1cf6c9d7033a052f6e383ce09c939606327faa108ec6ec4efb010f9f794b307b), [NFT mints](https://stellar.expert/explorer/testnet/tx/212324d74bbafa97b6063ece5462351daf486cdf6ff66aa8b44a71b0c04313c9).

"Simulate" is a demo of a paid run. It sends and charges nothing.

## How to run

You need Node.js 22 or newer.

```sh
git clone https://github.com/balegabme/BeatTheChain.git
cd BeatTheChain
npm ci
npm start
```

Open http://localhost:4180 and press "Free run". Stellar works right away, because its faucet account fills itself. For the other chains, `npm run faucet` prints the addresses to fill and where to get test coins.

You get one free run per chain and hour. Set `FREE_RUNS=20` for more.

```sh
npm test                       # unit tests
npm run test:chain             # contract runs on a local Hardhat chain
npm run race -- stellar send   # one run from the command line
```

`PORT` and `HOST` change the address. To put it on a server, see [docs/deploy.md](docs/deploy.md).

## Code

```
src/chains/   quote, prepare, race and refund on each chain
src/client/   the page
src/server/   faucet, results, main network data
contracts/    Arena.sol for the EVM chains
```

More in [how it works](docs/how-it-works.md) and [decisions](docs/decisions.md).

[MIT](LICENSE)
