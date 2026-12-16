// Public halves of the ed25519 keys that sign published catalogs. The private key is the
// CATALOG_SIGNING_KEY secret of the catalog-release environment on GitHub. To replace it, add the
// new key here and release ampul first, then switch the secret, then drop the old key.
export const catalogSigningKeys: readonly string[] = [
  `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAtJrwmhiadLk9kIlCDK6nN9lK36Nk1HJa+DGkpKIfc7M=
-----END PUBLIC KEY-----
`,
]
