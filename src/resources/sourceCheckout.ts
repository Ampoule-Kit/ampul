import path from 'node:path'

// Where the checkout is that ampul runs from. The built binary has none.
export const sourceCheckout = path.resolve(import.meta.dirname, '..', '..')
