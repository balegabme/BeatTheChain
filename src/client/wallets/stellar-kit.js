// More Stellar wallets, through the modules of Stellar Wallets Kit. They are loaded only on the payment screen.
import { AlbedoModule } from '@creit.tech/stellar-wallets-kit/modules/albedo';
import { HanaModule } from '@creit.tech/stellar-wallets-kit/modules/hana';
import { KleverModule } from '@creit.tech/stellar-wallets-kit/modules/klever';
import { RabetModule } from '@creit.tech/stellar-wallets-kit/modules/rabet';
import { xBullModule } from '@creit.tech/stellar-wallets-kit/modules/xbull';

const extensions = [new RabetModule(), new HanaModule(), new KleverModule()];
/** These run on their own website, so they work in every browser. */
const websites = [new xBullModule(), new AlbedoModule()];

const wallet = (module, website) => ({
  name: module.productName,
  website,
  address: async () => (await module.getAddress()).address,
  sign: async (xdr, address, networkPassphrase) =>
    (await module.signTransaction(xdr, { address, networkPassphrase })).signedTxXdr,
});

export async function kitWallets() {
  const there = await Promise.all(extensions.map((module) => module.isAvailable().catch(() => false)));
  return [
    ...extensions.filter((_, i) => there[i]).map((module) => wallet(module, false)),
    ...websites.map((module) => wallet(module, true)),
  ];
}
