const tag = h('span', {}, 'AI'); document.body.append(icon('hand', 26), tag); plug.on((what, a) => { if (what === 'who') tag.textContent = a; });
