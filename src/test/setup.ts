import 'fake-indexeddb/auto'
import { storeLang } from '../lib/i18n'

// the existing expectations are written in German; tests for English switch explicitly
storeLang('de')

// jsdom-free: provide the tiny bits our libs touch
if (!('crypto' in globalThis)) {
  // Node 20+ has webcrypto
  ;(globalThis as { crypto?: Crypto }).crypto = (await import('node:crypto'))
    .webcrypto as unknown as Crypto
}
