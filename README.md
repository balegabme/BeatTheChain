# Beat the chain

Measures how long you wait until a blockchain confirms your payment. Start a run and the page sends real payments on a test network for 10 seconds, or 15 on Stellar so that three ledgers fit in. Yours are red. You watch them wait, get sealed into a block, and then you get one number: the usual wait.

TPS figures describe a whole network. A user only notices their own wait, so this times that.

It is for developers choosing a chain for payments or games, and for anyone who wants to check a speed claim on their own connection. You get one free run per hour on each chain, without a wallet or an account.

![A run on Stellar testnet](docs/run.jpg)

## How to run

Node.js 22 or newer.

    npm install
    npm start

Open http://localhost:4180. On first start the server creates a Stellar testnet account and Friendbot fills it, so the free Stellar run works right away.

There are three ways to run:

- "Free run": the server pays with its test coins, once per hour on each chain. Stellar is the only chain it can fill by itself. On the others, send coins to the address that `npm run faucet` prints.
- "Use my wallet": you pay with your own test coins and get back what the run didn't use. One button opens a list of the wallets in your browser. EVM extensions such as MetaMask and Rabby work, so do Solana ones that follow the Wallet Standard (Phantom, Solflare). On Stellar the list has Varial (formerly Freighter), Rabet, Hana, Klever, xBull and Albedo, and the last two need no extension. An EVM wallet that doesn't know the test network is asked to add it. Varial has to be switched to Test Net by hand, so the page waits for you to do it. If you need coins, the start page links to a faucet for every test network.
- "Simulate": a mock-up of a paid run. It needs no coins and works on every chain.

The start page lists what a run would cost at main network prices. During the run the same list counts up with every confirmed transaction.

Settings, all optional: `PORT`, `HOST` (default 127.0.0.1, use 0.0.0.0 on a server), `FREE_RUNS` (free runs per visitor, chain and hour, default 1) and `PROXIED=1` if the server sits behind a reverse proxy. Set `FREE_RUNS=20` if you want to try a lot in one go.

The race runs in the browser, which also makes the keys and signs the transactions. The server is needed for the free runs because it holds the faucet keys. It also checks results on chain and stores them, and reads main network traffic and prices.

## The Stellar run

A Stellar ledger closes about every 5 seconds, so sending payments one at a time shows you very little. The page collects them instead:

1. Your browser makes a temporary account. The faucet or your wallet puts up to 2 XLM on it.
2. The page makes a payment roughly every 150 ms. Each key press or tap adds one.
3. Three seconds after each ledger closes, the waiting payments go out as one transaction, up to 100 at a time.
4. The ledger closes and all of them are final.
5. The server looks the transactions up on chain and counts the payments before it saves the result.
6. The account is merged back into the faucet or your wallet.

You can also run single transfers, game moves (a data entry), token swaps (a path payment through a liquidity pool) and NFT mints (an asset with a supply of one). All of it uses Stellar's built-in operations, so there is no contract to deploy.

Transactions on testnet:

- [The run in the picture](https://stellar.expert/explorer/testnet/tx/2d0be291454c335405eb11c5583ffb66d47c65073dd301027665ce43b375fe9a), second of its three transactions, 33 payments
- [Scripted run](https://stellar.expert/explorer/testnet/tx/756bf4b3e88adb723c7643f6c8e606247f97a50b7e108a216235209a461c7fa4)
- [Transfer](https://stellar.expert/explorer/testnet/tx/a60e5e02ae01799cc08c5a46a95ec1e439033b4ac27b15cec1dc814bf843f527), [game move](https://stellar.expert/explorer/testnet/tx/499a34800055dc7c77e02cbea9f87e9830299c65bb515724b569d8e6e809403b), [swap](https://stellar.expert/explorer/testnet/tx/c7af41894d045550fb1dc641cd284abc4490264bc1e26832e847ec65632ad4aa), [NFT mint](https://stellar.expert/explorer/testnet/tx/6ba265e03cfd8869d2f332e8538497f9767a81e90f90680a1e073948a491df6e), [pool opening](https://stellar.expert/explorer/testnet/tx/bd82d1852b26b40aaaff5bb93f99f977b604316ee8e4922c32ac485a986cdfd9)
- [Account that receives the payments](https://stellar.expert/explorer/testnet/account/GB2FLC54FK5PUVF5KIRS4LF54HNXTKDRK5IDTP2HB55TVTHLSNWI3E2X)

Testnet gets reset a few times a year. The links die when it does.

## Other chains

An account on these chains can have several transactions in one block, so the default run is "Five at once": five transfers, then the next five when those are confirmed. Single transfers are there too.

I have done real runs on RISE, Base, Monad, MegaETH, Arbitrum, Optimism, Ethereum and Solana. Sei, Avalanche, BNB Chain, Polygon, Unichain, Somnia, Berachain and Linea are wired up but have never had one. For those the page shows the time between blocks and says so.

The closest tools I found are [Chain Derby](https://github.com/SmoothBot/chain-derby), which races several EVM chains at once from a wallet you fund, and the [Aptos latency bench](https://github.com/aptos-labs/e2e-latency-bench), a script. I found no page that lets you time your own payments on Stellar.

## Unfinished or simulated

- The paid run is a mock-up. Its prices are live (without the small Ethereum data charge on some rollups), but the wallet, payment, transactions and refund are fake and the page says so. The app cannot take real money.
- Dark marks are replayed main network traffic. Testnets are nearly empty, so the server reads recent main network blocks and the page plays them at the same rate.
- In the close-up of your block, a test block with fewer than 10 transactions is swapped for a recent main network block with your bricks added. The title and the text say so.
- The red marks on the start page are a demo. During a real run each one is a payment on chain.
- `src/server/first-results.jsonl` holds real runs from my laptop, most of them scripted. The usual waits describe my connection until more people run it, and some actions have only one run per chain.
- The server checks payment counts on chain. It cannot check the timings, which come from the browser.
- Varial is the only real wallet I have paid with, on Stellar testnet. The EVM and Solana wallets go through [wagmi](https://github.com/wevm/wagmi) and the [Wallet Standard](https://github.com/wallet-standard/wallet-standard) library. I tested those payments with stand-in extensions that sign with a real key. Rabet, Hana, Klever, xBull and Albedo come from [Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit) and I haven't paid with any of them.
- Wallet apps on a phone don't connect, because that needs WalletConnect.
- Solana has no NFT mint.
- The layout was tested at phone sizes in a desktop browser. I haven't tried a real phone.
- Opening the audio can freeze the page for a second or two after you press Start. The clock isn't running yet at that point.
- Free runs are counted by IP address and in memory, so a restart resets them and people behind one router share them.
- Nobody has audited any of this. Testnets only.

## Code

    src/chains/   talks to the chains: quote, prepare, race, refund
    src/client/   the page: screens, picture, sound, wallets
    src/server/   faucet, results, main network traffic and prices
    contracts/    Arena.sol, used for game moves, swaps and mints on EVM chains
    scripts/      deploy, faucet status, races from the command line
    test/         unit tests, and races on a local Hardhat chain

    npm test                      unit tests
    npm run race -- stellar hits  one real race from the command line (or send, burst, game, swap, mint)
    npm run faucet                faucet balances, and where to claim more
    npm run deploy                deploy the contract and pools where they are missing

`npm run test:chain` runs the transfers, moves, swaps and mints on a throwaway Hardhat chain.

The faucet keys are created on first start and stay in `data/`, which git ignores. Don't send real money to them.

[docs/how-it-works.md](docs/how-it-works.md) covers the timing and the files in more detail. [docs/decisions.md](docs/decisions.md) has the reasons behind the design.

[MIT licence](LICENSE).
