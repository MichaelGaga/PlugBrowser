let all = [], at = 0; const go = i => plug.do('dropGo', all[i].url);
const draw = () => document.body.replaceChildren(h('div.list', {}, all.map((x, i) => h('button' + (i === at ? '.lit' : ''), { onmousedown: e => { e.preventDefault(); go(i); } }, icon(x.search ? 'find' : x.star ? 'star' : 'clock', 17), h('b', {}, x.title), h('small', {}, x.sub)))));
plug.on((what, a) => { if (what === 'drop') { all = a; at = 0; draw(); } if (what === 'pick') { at = a; draw(); plug.do('dropText', all[a].url); } });
