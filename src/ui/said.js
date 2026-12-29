// What an AI wrote to the person, at the bottom of the page.
plug.on((what, a) => { if (what !== 'said') return; const box = h('div.saidbox', { role: 'status' }, h('i.mark', {}, icon('plug', 18)), h('div.grow', {}, h('b', {}, a.name), h('p', {}, a.text)), h('button', { title: 'Close', onclick: () => plug.do('saidStop') }, 'Close')); document.body.replaceChildren(box); plug.do('saidSize', box.getBoundingClientRect().height + 16); });
addEventListener('resize', () => { const b = document.querySelector('.saidbox'); if (b) plug.do('saidSize', b.getBoundingClientRect().height + 16); });
