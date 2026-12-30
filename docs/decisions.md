# Decisions

## The race

- Every kind of run sends many transactions. A single one says little about a chain, and a burst is closer to what an app does.
- One chain per run, one score. Earlier runs and other chains are shown afterwards.
- Every run gets a temporary wallet. Its key never leaves the browser, and unused coins go back at the end.
- The page makes the payments and keys only add more. An early version was a typing contest against the chain, and it was no fun because the chain always lost.
- On Stellar the page adds one every 150 ms for 12.4 of its 15 seconds. That fills three ledgers and leaves nothing waiting for a fourth.
- Runs are compared with runs of the same kind. Stellar's time includes the wait to be packed, and the start page says so.
- Bursts of five are at least 500 ms apart, 1.5 seconds on Solana and 2 on Sei, because the free public nodes turn away faster senders.
- The headline only names a chain with three or more runs. A run that broke off isn't saved, because its slowest transaction is missing.
- A lost request doesn't end an EVM run. The same signed transaction goes out again while the clock keeps running.

## Paying

- One free run per hour is enough to try a chain, and a visitor can't empty the faucet with it. At most 200 free runs an hour go out per chain.
- One wallet button with one list behind it. Finding and connecting wallets is left to maintained libraries, because every wallet has its own bugs: wagmi (the part under RainbowKit) for EVM and the Wallet Standard library for Solana. RainbowKit itself needs React and only knows EVM wallets, so the list is ours.
- The faucet links go to public faucets of each network. Some of them ask for coins on the main network, and the list says which.
- For Stellar we load five wallet modules of Stellar Wallets Kit, pinned to one version, and only on the payment screen. Its own dialog isn't used. Varial has our own code, because the page has to wait for its network switch.
- The price list counts a transaction once it is confirmed. The refund transfer and the platform fee are in it from the start, because they don't depend on the number of transactions.
- Real runs show the fees in test coins, without dollars, because test coins have no price.

## Stellar

- An account can place one transaction per ledger, so everything is packed. The network allows 100 operations in one.
- We offer up to 10,000 stroops per operation. The network charges the going rate, normally 100.
- Account contents are read through RPC, because Horizon's `/accounts` was returning error 500 on testnet. Horizon still checks saved runs and gives the ledger speed.
- NFTs are copies of one edition, issued by a second account derived from the run key. A separate asset for each one would lock 0.5 XLM a piece until the end of the run. It is merged back at the end.

## Look

- Red means yours, apart from the main button. Everything else is black, white and grey.
- Time runs from right to left, to scale. A mark is a transaction and its width is the work it does.
- On slow chains your payments fill whole rows on top of the block, and the red line below is as long as the block was open. The usual wait is shorter for packed payments, because most of them are made while the block is already open. That number is the big one at the top.
- `spanOf` and `fit` in layout.js pick the time on screen and the brick size, so blocks look full on chains from 0.2 to 12 seconds.
- On fast chains the big number changes at most four times a second, so you can read it.
- With reduced motion the marks don't fly and the picture moves twice a second.
- Opening audio blocks the page for 1 to 2.5 seconds on my laptop. It opens right after the next screen is painted and never during a run.
- The close-up waits until the next block has begun before it reads one, because fast chains confirm before a block is complete.
- Stellar, Solana and Arbitrum blocks show no "% full", because their limit is missing or too large to mean anything.

## Other chains

- Game moves, swaps and mints on EVM chains go through `contracts/Arena.sol`, at 0xAb3D1609Dce448b71459676450A480444C3D133C on eight testnets. It has no owner and no audit, and its source is not verified on the explorers.
- The address comes from the compiled bytecode (CREATE2), so any edit to Arena.sol means a new deployment.
- Solana swaps use the existing SPL Token Swap program with a test pool. The game move is a small token payment plus a memo.
- MegaETH asks apps not to run a faucet, so the page sends you to the official one.
- RISE and MegaETH links open the app's own transaction page, because their explorers were down or closing.
- RISE's gas price can jump thousands of times within seconds, so a run there always gets at least 0.000002 ETH.
- Optimism's official RPC is fast but drops transactions now and then. The app resends and falls back to a second RPC, which answers once per block.
- Monad charges for the gas limit, so its faucet runs dry first.

## Before a real launch

- Test paying with real wallets, and add WalletConnect for phones. It needs a project ID from Reown.
- Host it, and keep the results and the free-run counts in a database.
- Pay for one RPC per chain and test it under load.
- Serve the typeface ourselves. Google Fonts sees every visitor's IP address.
- Save the region of a run, because distance changes the wait.
