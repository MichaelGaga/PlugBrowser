// A bigger made-up shop for the site memory: menus, a cookie notice, a search, many products, an account, and a second version with parts moved.
import http from 'node:http';
export const market = { v: 1 };
const menu = ['Books', 'Music', 'Games', 'Garden', 'Kitchen', 'Toys', 'Sport', 'Travel', 'Pets', 'Office', 'Outdoor', 'Gifts', 'Baby', 'Health', 'Tools'], foot = ['About us', 'Careers', 'Press', 'Shipping', 'Returns policy', 'Gift cards', 'Store finder', 'Privacy', 'Contact us', 'Help centre'];
const slug = s => s.toLowerCase().replace(/ /g, '-');
const page = (t, b, who) => `<!doctype html><meta charset=utf-8><title>${t} - Corner Market</title><body style="font:16px sans-serif;margin:0"><header><a href=/>Corner Market</a><nav>${menu.map(m => `<a href=/${slug(m)}>${m}</a> `).join('')}</nav>${who ? `<button>Hi ${who}</button><a href="/account">${who}'s account</a>` : '<a href=/signin>Sign in</a>'}<button>Basket</button></header>
<main style="padding:20px">${b}</main><footer>${foot.map(m => `<a href=/${slug(m)}>${m}</a> `).join('')}<p>Corner Market is a made-up shop that sells everything under one roof and has been doing so for years and years.</p></footer>
<div id=ck style="position:fixed;bottom:0;left:0;right:0;background:#ffe;padding:12px">We use cookies to keep the shop running. <button onclick="document.cookie='ok=1;path=/';ck.remove()">Accept cookies</button></div><script>if(document.cookie.includes('ok=1'))ck.remove()</script>`;
export function serveMarket(port) {
  return new Promise(done => { const s = http.createServer((q, a) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname, who = /who=robin/.test(q.headers.cookie || '') ? 'Robin Vale' : ''; let m, b; a.setHeader('content-type', 'text/html');
    const find = market.v === 1 ? '<form action=/find><input name=q aria-label="Search the shop"><button>Search</button></form>' : '<form action=/find><input name=q aria-label="What are you after"><button>Go</button></form>';
    if (p === '/signin') { a.writeHead(302, { 'set-cookie': 'who=robin;Path=/', location: '/account' }); return a.end(); }
    if (p === '/') b = page('Home', `<h1>Welcome in</h1>${find}<p>Today only: free delivery.</p>`, who);
    else if (p === '/find') b = page('Results', `<h1>Results for ${u.searchParams.get('q')}</h1>${find}<label>Sort by <select><option>Newest<option>Cheapest</select></label><button>Show filters</button><ul>${Array.from({ length: 12 }, (_, i) => `<li><a href="/item/${88120 + i}-blue-kettle-${i}">Blue kettle number ${i}</a> $${20 + i}.95 <button>Add Blue kettle number ${i}</button></li>`).join('')}</ul>`, who);
    else if ((m = p.match(/^\/item\/(\d+)/))) b = page('Kettle ' + m[1], `<h1>Blue kettle ${m[1]}</h1><p>In stock, 4 left. $24.95</p><label>How many <input name=n value=1></label><button onclick="document.getElementById('o').textContent='Added'">Add to basket</button>${market.v === 2 ? '<button>Save for later</button>' : ''}<p id=o></p>`, who);
    else if (p === '/account') b = page('Account', `<h1>${who}</h1><p>12 Example Street, order 99812</p><button>Message from Sarah Jones</button><button>Card ending 4242</button><button>Edit address</button><label>Phone <input value="0400 111 222"></label>`, who);
    else b = page(p.slice(1), `<h1>${p.slice(1)}</h1><p>Things to see here.</p>`, who);
    a.end(b); }).listen(port, () => done(s)); });
}
