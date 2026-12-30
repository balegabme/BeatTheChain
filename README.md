# Beat the chain

Times how long you wait until a blockchain confirms your transaction. Press start and the page sends real transactions on a test network for 10 seconds, or 15 on Stellar. Yours are red. You watch them wait, get sealed into a block, and end up with one number: the usual wait.

TPS figures describe a whole network. A user only notices their own wait. This is for developers picking a chain for payments or games, and for anyone who wants to check a speed claim on their own connection.

![A run on Stellar testnet](docs/run.jpg)

## Install and run

You need Git and Node.js 22 or newer. There are no API keys, database or config files.

    git clone https://github.com/balegabme/BeatTheChain.git
    cd BeatTheChain
    npm ci
    npm start

Open http://localhost:4180 and press "Free run". The first start creates a Stellar testnet account and Friendbot fills it, so Stellar works right away. You don't need a wallet.

To check an install without a browser:

    npm test                      unit tests
    npm run race -- stellar send  one real run on Stellar testnet, prints the wait and a transaction hash

It is one Node process that serves the page and the API. [docs/deploy.md](docs/deploy.md) has the steps for a Linux server with HTTPS.

| Setting | Default | |
|---|---|---|
| `PORT` | 4180 | |
| `HOST` | 127.0.0.1 | 0.0.0.0 lets other machines connect |
| `FREE_RUNS` | 1 | Free runs per visitor, chain and hour. Use 20 if you want to try a lot |
| `PROXIED` | off | Set to 1 behind a reverse proxy, or all visitors share one limit |

## The Stellar run

A Stellar ledger closes about every 5 seconds and an account gets one transaction in each. Sending payments one at a time shows you very little, so the page packs them:

1. Your browser makes a temporary account. The faucet or your wallet puts up to 2 XLM on it.
2. The page makes a payment roughly every 150 ms. Each key press or tap adds one.
3. Three seconds after each ledger closes, the waiting payments go out as one transaction, up to 100 at a time.
4. The ledger closes and all of them are final. A run covers three ledgers and about 83 payments.
5. The server looks the transactions up on chain and counts what is in them before it saves the result.
6. The account is merged back into the faucet or your wallet.

Game moves (data entries), token swaps (path payments through a liquidity pool) and NFT mints (copies of one edition) are packed the same way. All of it uses Stellar's built-in operations, so there is no contract to deploy.

On testnet: [33 payments](https://stellar.expert/explorer/testnet/tx/2d0be291454c335405eb11c5583ffb66d47c65073dd301027665ce43b375fe9a) from the run in the picture, [game moves](https://stellar.expert/explorer/testnet/tx/570795a5bdedcb4643e110067b9362d6417dfa6b134dfd44ea9666ca9d0ff862), [33 swaps](https://stellar.expert/explorer/testnet/tx/1cf6c9d7033a052f6e383ce09c939606327faa108ec6ec4efb010f9f794b307b), [33 NFT mints](https://stellar.expert/explorer/testnet/tx/212324d74bbafa97b6063ece5462351daf486cdf6ff66aa8b44a71b0c04313c9) and [the account that receives the payments](https://stellar.expert/explorer/testnet/account/GB2FLC54FK5PUVF5KIRS4LF54HNXTKDRK5IDTP2HB55TVTHLSNWI3E2X). The links die when testnet is reset, which happens a few times a year.

## Other chains

Here an account can have several transactions in one block, so five go out together, and the next five follow when those are confirmed.

Usual wait for one payment, measured from my laptop in 2 to 25 runs per chain:

| Arbitrum | Base | Optimism | Monad | Sei | RISE | Solana | Stellar | Ethereum |
|---|---|---|---|---|---|---|---|---|
| 0.23 s | 0.29 s | 0.31 s | 0.32 s | 0.51 s | 0.52 s | 0.80 s | 4.1 s | 11.7 s |

Stellar's time includes the wait to be packed. The runs behind these numbers are in [first-results.jsonl](src/server/first-results.jsonl). MegaETH works too, but with your own test coins only.

Free runs on these chains need test coins. `npm run faucet` prints the address to fill and where to claim them. Avalanche, BNB Chain, Polygon, Unichain, Somnia, Berachain and Linea are wired up but have never had a real run. For those the page shows the time between blocks and says so.

The closest tools I found are [Chain Derby](https://github.com/SmoothBot/chain-derby), which races several EVM chains at once from a wallet you fund, and the [Aptos latency bench](https://github.com/aptos-labs/e2e-latency-bench), a script. I found no page that lets you time your own payments on Stellar.

## Wallets

A free run needs none. With "Use my wallet" you pay with your own test coins and get back what the run didn't use.

- Stellar: Varial (formerly Freighter), Rabet, Hana, Klever, xBull and Albedo
- EVM: browser extensions such as MetaMask and Rabby
- Solana: extensions that follow the Wallet Standard, such as Phantom and Solflare

Varial is the only one I have paid with for real. I tested the EVM and Solana payments with stand-in extensions that sign with a real key. The other Stellar wallets come from [Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit) and are untested. Wallet apps on a phone don't connect.

## Unfinished or simulated

- Testnets only, and nobody has audited it.
- "Simulate" is a mock-up of a paid run. Its prices are live main network prices (without the small Ethereum data charge on some rollups), but the wallet, payment, transactions and refund are fake and the page says so. The app cannot take real money.
- Dark marks are replayed main network traffic, because testnets are nearly empty. The red marks on the start page are a demo. During a real run each red mark is on chain.
- If your test block has fewer than 10 transactions, the close-up shows a recent main network block with your bricks added, and says so.
- The server checks the number of transactions on chain. It cannot check the timings, which come from the browser.
- Most of the saved runs are scripted, all from one connection, and some kinds of run have been done once or not at all on a chain.
- Free runs are counted by IP address and in memory. A restart resets them, and people behind one router share them.
- Solana has no NFT mint.
- I tested the layout at phone sizes in a desktop browser. I haven't tried a real phone.
- Opening the audio can freeze the page for a second or two before the clock starts.

## Code

    src/chains/   talks to the chains: quote, prepare, race, refund
    src/client/   the page: screens, picture, sound, wallets
    src/server/   faucet, results, main network traffic and prices
    contracts/    Arena.sol, used for game moves, swaps and mints on EVM chains
    scripts/      deploy, faucet status, races from the command line
    test/         unit tests, and races on a local Hardhat chain

The race runs in the browser, which makes the keys and signs the transactions. The server holds the faucet keys, checks and stores results, and reads main network traffic and prices. It creates the faucet keys on first start in `data/`, which git ignores. Don't send real money to them.

`npm run test:chain` runs payments, moves, swaps and mints on a throwaway Hardhat chain.

[How it works](docs/how-it-works.md) covers the timing and the files, [decisions](docs/decisions.md) the reasons behind the design.

[MIT licence](LICENSE)
