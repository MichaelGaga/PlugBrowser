// What the site memory lets through: kinds of page, and names it may keep.  node tests/names.mjs
import { build } from 'esbuild'; import { ok, sum } from './kit.mjs';
await build({ entryPoints: ['src/main/memory.js'], bundle: true, platform: 'node', format: 'esm', outfile: 'build/test/memory.mjs' }); const { kindOf, plainName } = await import(new URL('../build/test/memory.mjs', import.meta.url));
for (const [u, k] of [['https://www.shop.com/product/8841-blue-shoe?id=9#x', 'shop.com/product/*'], ['https://a.com/users/robinv/posts', 'a.com/users/*/posts'], ['https://a.com/@robin', 'a.com/*'], ['https://a.com/reset/kJh7sTq0Zx', 'a.com/reset/*'], ['https://a.com/', 'a.com/'], ['https://a.com/u/%E0%A4%A', 'a.com/u/*'], ['https://a.com/index.html', 'a.com/index.html']]) ok(u + ' is ' + k, kindOf(u) === k, kindOf(u));
for (const n of ['Add to basket', 'Search', 'Sort by Newest', 'Email address', 'Save for later', 'Sign in', 'Next', 'First name', 'Add to Cart', 'Suche', '検索', 'Remove']) ok('keeps ' + n, plainName(n));
for (const n of ['Hi Robin', 'Welcome back, Jo', 'robin@example.com', 'Card ending 4242', 'Message Sarah Jones', '$24.95', 'Assets 70', 'Signed in as jo', 'Pay $5', '', 'a very long name that goes on and on past what any button on a page would ever say']) ok('drops ' + (n || 'nothing'), !plainName(n));
process.exit(sum() ? 1 : 0);
