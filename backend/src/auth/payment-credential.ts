import {
  Address,
  BaseAddress,
  EnterpriseAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';

export function paymentKeyHash(address: Address) {
  return (
    BaseAddress.from_address(address) ?? EnterpriseAddress.from_address(address)
  )
    ?.payment_cred()
    .to_keyhash();
}
