// Only used as a throwaway local chain for tests: a block every 400 ms.
module.exports = {
  solidity: {
    version: '0.8.28',
    settings: { optimizer: { enabled: true, runs: 10000 }, evmVersion: 'paris' },
  },
  networks: { hardhat: { chainId: 31337, mining: { auto: false, interval: 400 } } },
};
