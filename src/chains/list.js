/**
 * Every chain the page knows. Add one by adding an entry here and its main network in src/server/mainnet/networks.js.
 *
 * @typedef {object} Chain
 * @property {number} id chain id. Solana and Stellar have none, so theirs are made up
 * @property {string} name
 * @property {string} net name of the test network
 * @property {string} symbol the test coin
 * @property {string} [mainSymbol] the coin of the main network, where the test coin has another name
 * @property {number} [decimals] 18 when left out
 * @property {boolean} [svm] Solana
 * @property {boolean} [xlm] Stellar
 * @property {boolean} [opStack] charges an extra fee for posting its data to Ethereum
 * @property {string} rpc
 * @property {string} [horizon] Stellar's server for ledgers and operations
 * @property {string} [friendbot] where Stellar hands out test coins
 * @property {string} [backup] second RPC, for when the first one limits us
 * @property {number} fastMs quickest confirmation we expect. Decides how many transactions a run must be able to pay for
 * @property {number} [pollMs] how often to ask for a receipt
 * @property {number} [paceMs] the shortest time between two bursts, where the public node limits requests
 * @property {number} [beatMs] fixed time between blocks, where that is long enough to see
 * @property {number} [blockMs] usual time between blocks, for chains without saved runs
 * @property {number} [settleMs] pause before the refund. Monad limits wallets with a low balance for a few blocks
 * @property {number} [gasPad] gas limit in percent of the estimate. Monad charges for the limit, so it is tighter there
 * @property {string} [minWei] always fund at least this much, for chains whose price jumps around
 * @property {boolean} [bare] our contract is not deployed there, so real runs can only send payments
 * @property {string} [feeWei] platform fee, off when left out
 * @property {string} [feeTo] who gets it
 * @property {string} explorer where a transaction can be looked up
 * @property {string} [explorerEnds] the day that site closes
 * @property {boolean} [ownView] that site is unreliable or closing, so links open our own transaction page first
 * @property {string} claim public faucet
 * @property {string} [claimNote] what that faucet asks for, in a few words
 * @property {boolean} [ownFaucet] false where the chain asks apps not to run a faucet
 */

/** @type {Chain[]} */
export const CHAINS = [
  {
    id: 900003,
    xlm: true,
    beatMs: 5000,
    name: 'Stellar',
    net: 'testnet',
    symbol: 'XLM',
    decimals: 7,
    rpc: 'https://soroban-testnet.stellar.org',
    horizon: 'https://horizon-testnet.stellar.org',
    friendbot: 'https://friendbot.stellar.org',
    fastMs: 4000,
    explorer: 'https://stellar.expert/explorer/testnet/tx/',
    claim: 'https://lab.stellar.org/account/fund',
  },
  {
    id: 11155931,
    name: 'RISE',
    net: 'testnet',
    symbol: 'ETH',
    rpc: 'https://testnet.riselabs.xyz',
    fastMs: 80,
    minWei: '2000000000000',
    opStack: true,
    ownView: true,
    explorer: 'https://explorer.testnet.riselabs.xyz/tx/',
    claim: 'https://faucet.testnet.riselabs.xyz',
  },
  {
    id: 84532,
    name: 'Base',
    net: 'Sepolia',
    symbol: 'ETH',
    rpc: 'https://sepolia.base.org',
    fastMs: 200,
    opStack: true,
    explorer: 'https://base-sepolia.blockscout.com/tx/',
    claim: 'https://docs.base.org/base-chain/network-information/network-faucets',
    claimNote: 'Several to choose from',
  },
  {
    id: 10143,
    name: 'Monad',
    net: 'testnet',
    symbol: 'MON',
    rpc: 'https://testnet-rpc.monad.xyz',
    fastMs: 300,
    settleMs: 4000,
    gasPad: 110,
    explorer: 'https://testnet.monadvision.com/tx/',
    claim: 'https://faucet.monad.xyz',
  },
  {
    id: 6343,
    name: 'MegaETH',
    net: 'testnet',
    symbol: 'ETH',
    rpc: 'https://carrot.megaeth.com/rpc',
    fastMs: 80,
    opStack: true,
    ownView: true,
    explorerEnds: '2026-12-31',
    explorer: 'https://testnet-mega.etherscan.io/tx/',
    claim: 'https://testnet.megaeth.com',
    ownFaucet: false,
  },
  {
    id: 421614,
    name: 'Arbitrum',
    net: 'Sepolia',
    symbol: 'ETH',
    rpc: 'https://sepolia-rollup.arbitrum.io/rpc',
    fastMs: 200,
    explorer: 'https://arbitrum-sepolia.blockscout.com/tx/',
    claim: 'https://www.alchemy.com/faucets/arbitrum-sepolia',
    claimNote: 'Needs some ETH on mainnet',
  },
  {
    id: 11155420,
    name: 'Optimism',
    net: 'Sepolia',
    symbol: 'ETH',
    rpc: 'https://sepolia.optimism.io',
    backup: 'https://optimism-sepolia-rpc.publicnode.com',
    pollMs: 120,
    fastMs: 200,
    opStack: true,
    explorer: 'https://sepolia-optimism.etherscan.io/tx/',
    claim: 'https://docs.optimism.io/app-developers/tools/build/faucets',
    claimNote: 'Several to choose from',
  },
  {
    id: 11155111,
    beatMs: 12000,
    name: 'Ethereum',
    net: 'Sepolia',
    symbol: 'ETH',
    rpc: 'https://ethereum-sepolia-rpc.publicnode.com',
    fastMs: 6000,
    explorer: 'https://sepolia.etherscan.io/tx/',
    claim: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia',
  },
  {
    id: 900002,
    svm: true,
    paceMs: 1500, // the public node allows about four sends a second
    name: 'Solana',
    net: 'devnet',
    symbol: 'SOL',
    decimals: 9,
    rpc: 'https://api.devnet.solana.com',
    fastMs: 240,
    explorer: 'https://explorer.solana.com/tx/',
    claim: 'https://faucet.solana.com',
  },
  {
    id: 1328,
    name: 'Sei',
    net: 'testnet',
    symbol: 'SEI',
    rpc: 'https://evm-rpc-testnet.sei-apis.com', // about 150 requests in 10 seconds
    pollMs: 120,
    paceMs: 2000,
    fastMs: 400,
    blockMs: 420,
    explorer: 'https://testnet.seiscan.io/tx/',
    claim: 'https://docs.sei.io/learn/faucet',
  },
  // Without test coins and our contract. A real run needs your own coins and can only send them. Remove `bare` after `npm run deploy`.
  {
    id: 43113,
    bare: true,
    name: 'Avalanche',
    net: 'Fuji',
    symbol: 'AVAX',
    rpc: 'https://api.avax-test.network/ext/bc/C/rpc',
    backup: 'https://avalanche-fuji-c-chain-rpc.publicnode.com',
    fastMs: 1000,
    blockMs: 1260,
    explorer: 'https://testnet.snowtrace.io/tx/',
    claim: 'https://build.avax.network/console/primary-network/faucet',
  },
  {
    id: 97,
    bare: true,
    name: 'BNB Chain',
    net: 'testnet',
    symbol: 'tBNB',
    rpc: 'https://bsc-testnet-rpc.publicnode.com',
    mainSymbol: 'BNB',
    fastMs: 400,
    blockMs: 450,
    explorer: 'https://testnet.bscscan.com/tx/',
    claim: 'https://www.bnbchain.org/en/testnet-faucet',
    claimNote: 'Needs 0.002 BNB on mainnet',
  },
  {
    id: 80002,
    bare: true,
    name: 'Polygon',
    net: 'Amoy',
    symbol: 'POL',
    rpc: 'https://polygon-amoy-bor-rpc.publicnode.com',
    fastMs: 1000,
    blockMs: 1000,
    explorer: 'https://amoy.polygonscan.com/tx/',
    claim: 'https://faucet.polygon.technology',
  },
  {
    id: 1301,
    bare: true,
    name: 'Unichain',
    net: 'Sepolia',
    symbol: 'ETH',
    rpc: 'https://sepolia.unichain.org',
    backup: 'https://unichain-sepolia-rpc.publicnode.com',
    opStack: true,
    fastMs: 200,
    blockMs: 1000,
    explorer: 'https://sepolia.uniscan.xyz/tx/',
    claim: 'https://faucet.quicknode.com/unichain/sepolia',
    claimNote: 'Needs some ETH on mainnet',
  },
  {
    id: 50312,
    bare: true,
    name: 'Somnia',
    net: 'testnet',
    symbol: 'STT',
    rpc: 'https://dream-rpc.somnia.network',
    mainSymbol: 'SOMI',
    fastMs: 100,
    blockMs: 100,
    explorer: 'https://shannon-explorer.somnia.network/tx/',
    claim: 'https://explorer.testnet.somnia.network/faucet',
  },
  {
    id: 80069,
    bare: true,
    name: 'Berachain',
    net: 'Bepolia',
    symbol: 'BERA',
    rpc: 'https://bepolia.rpc.berachain.com',
    fastMs: 2000,
    blockMs: 2000,
    explorer: 'https://testnet.berascan.com/tx/',
    claim: 'https://bepolia.faucet.berachain.com',
  },
  {
    id: 59141,
    bare: true,
    name: 'Linea',
    net: 'Sepolia',
    symbol: 'ETH',
    rpc: 'https://rpc.sepolia.linea.build',
    backup: 'https://linea-sepolia-rpc.publicnode.com',
    fastMs: 2000,
    blockMs: 3800,
    explorer: 'https://sepolia.lineascan.build/tx/',
    claim: 'https://docs.linea.build/network/build/get-testnet-eth',
    claimNote: 'Several to choose from',
  },
];
export const LOCAL = {
  ownView: true,
  id: 31337,
  name: 'Local',
  net: 'dev chain',
  symbol: 'ETH',
  rpc: 'http://127.0.0.1:8545',
  fastMs: 200,
  feeWei: '1000000000000',
  feeTo: '0x000000000000000000000000000000000000bEEF',
};
export const explorerUrl = (chain, hash) =>
  chain.explorer && !(chain.explorerEnds && new Date() > new Date(chain.explorerEnds))
    ? chain.explorer + hash + (chain.svm ? '?cluster=devnet' : '')
    : null;
export const txUrl = (chain, hash) =>
  chain.ownView ? `/?chain=${chain.id}&tx=${hash}` : explorerUrl(chain, hash);
