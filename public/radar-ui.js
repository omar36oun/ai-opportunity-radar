(function () {
  function makeEl(h) { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function(c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }

  function calc(p) {
    const r = p.returnPct / 100;
    const price = p.sell * p.qty * (1 - p.bundleDisc / 100);
    const cogs = p.costUsd * p.fx * p.qty;
    const okProfit = price - cogs - p.delivery;
    const netPerOrder = (1 - r) * okProfit - r * (2 * p.delivery) - p.cpa;
    const beCpa = (1 - r) * okProfit - r * (2 * p.delivery);
    const beRoas = beCpa > 0 ? price / beCpa : Infinity;
    return { price: price, cogs: cogs, netPerOrder: netPerOrder, beCpa: beCpa, beRoas: beRoas };
  }
  function fmt(n) { return isFinite(n) ? n.toFixed(1) : '\u221e'; }

  function calcView(root, init) {
    const st = {
      costUsd: +init.costUsd || 5, fx: 3.6, sell: +init.sellPrice || 120,
      qty: 1, bundleDisc: 0, delivery: 25, cpa: 20, returnPct: 10,
    };
    const fields = [
      ['costUsd', '\u062a\u0643\u0644\u0641\u0629 \u0627\u0644\u0635\u064a\u0646 (\u0024)'],
      ['fx', '\u0633\u0639\u0631 \u0627\u0644\u062f\u0648\u0644\u0627\u0631 (\u20aa)'],
      ['sell', '\u0633\u0639\u0631 \u0627\u0644\u0642\u0637\u0639\u0629 (\u20aa)'],
      ['delivery', '\u0627\u0644\u062a\u0648\u0635\u064a\u0644 (\u20aa)'],
      ['cpa', '\u062a\u0643\u0644\u0641\u0629 \u0627\u0644\u0625\u0639\u0644\u0627\u0646 \u0644\u0643\u0644 \u0637\u0644\u0628 (\u20aa)'],
      ['returnPct', '\u0646\u0633\u0628\u0629 \u0627\u0644\u0631\u0627\u062c\u0639 %']
    ];
    const box = makeEl('<div dir="rtl" style="padding:14px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:16px;margin:12px 0">' +
      '<b style="font-size:14px;color:#065f46">\ud83e\uddee \u062d\u0627\u0633\u0628\u0629 \u0627\u0644\u0623\u0631\u0628\u0627\u062d \u0627\u0644\u062a\u0641\u0627\u0639\u0644\u064a\u0629 (1 / 2 / 3 \u0642\u0637\u0639)</b>' +
      '<div class="g" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px"></div>' +
      '<div class="out" style="margin-top:12px"></div></div>');
    const g = box.querySelector('.g');
    fields.forEach(function(pair) {
      const k = pair[0], label = pair[1];
      const w = makeEl('<label style="font-size:12px;color:#374151;font-weight:600">' + label +
        '<input type="number" inputmode="decimal" step="any" value="' + st[k] + '" dir="ltr" ' +
        'style="width:100%;padding:8px;margin-top:3px;border-radius:8px;border:1px solid #cbd5e1;font-weight:700"></label>');
      w.querySelector('input').oninput = function(e) { st[k] = +e.target.value || 0; draw(); };
      g.appendChild(w);
    });
    const out = box.querySelector('.out');
    function draw() {
      const rows = [1, 2, 3].map(function(q) {
        const disc = q === 1 ? 0 : (q === 2 ? 10 : 15);
        const r = calc(Object.assign({}, st, { qty: q, bundleDisc: disc }));
        const good = r.netPerOrder >= 50;
        return '<tr style="text-align:center;border-bottom:1px solid #e5e7eb">' +
          '<td style="padding:6px 2px;font-weight:700">' + q + ' \u0642\u0637\u0639\u0629</td>' +
          '<td dir="ltr" style="padding:6px 2px">' + fmt(r.price) + '\u20aa</td>' +
          '<td dir="ltr" style="padding:6px 2px;color:' + (good ? '#16a34a' : '#dc2626') + ';font-weight:800">' + fmt(r.netPerOrder) + '\u20aa</td>' +
          '<td dir="ltr" style="padding:6px 2px">' + fmt(r.beCpa) + '\u20aa</td>' +
          '<td dir="ltr" style="padding:6px 2px">' + fmt(r.beRoas) + 'x</td></tr>';
      }).join('');
      out.innerHTML = '<table style="width:100%;font-size:13px;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden">' +
        '<tr style="background:#f3f4f6;color:#4b5563;font-size:11px"><th style="padding:6px">\u0627\u0644\u0639\u0631\u0636</th><th>\u0633\u0639\u0631 \u0627\u0644\u0628\u0643\u062c</th><th>\u0635\u0627\u0641\u064a/\u0637\u0644\u0628</th><th>\u0623\u0642\u0635\u0649 CPA</th><th>ROAS \u0627\u0644\u062a\u0639\u0627\u062f\u0644</th></tr>' +
        rows + '</table>' +
        '<div style="font-size:11px;color:#6b7280;margin-top:6px">\u062e\u0635\u0645 \u0627\u0644\u0628\u0643\u062c: 10% \u0644\u0644\u0642\u0637\u0639\u062a\u064a\u0646 \u064815% \u0644\u0644\u062b\u0644\u0627\u062b. \u0627\u0644\u0623\u062e\u0636\u0631 = \u0635\u0627\u0641\u064a 50\u20aa \u0623\u0648 \u0623\u0643\u062b\u0631.</div>';
    }
    draw();
    root.appendChild(box);
  }

  function kitView(root, init) {
    const box = makeEl('<div dir="rtl" style="margin:12px 0">' +
      '<button class="go" style="width:100%;padding:13px;border-radius:12px;border:0;font-size:14px;font-weight:800;background:#2563eb;color:#fff;cursor:pointer;box-shadow:0 4px 12px rgba(37,99,235,0.2)">\ud83d\ude80 \u0648\u0644\u0651\u062f \u062d\u0642\u064a\u0628\u0629 \u0627\u0644\u0628\u064a\u0639 \u0627\u0644\u0643\u0627\u0645\u0644\u0629 (\u0625\u0639\u0644\u0627\u0646 + \u0641\u064a\u062f\u064a\u0648 + \u0635\u0641\u062d\u0629 \u0647\u0628\u0648\u0637 + COD)</button>' +
      '<div class="res"></div></div>');
    const res = box.querySelector('.res');
    function copy(t, btn) {
      navigator.clipboard.writeText(t).then(function() {
        const old = btn.textContent;
        btn.textContent = '\u2705';
        setTimeout(function() { btn.textContent = old; }, 1500);
      });
    }
    function sec(title, text) {
      const d = makeEl('<div style="margin-top:10px;padding:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center"><b>' + title + '</b><button style="border:1px solid #cbd5e1;background:#fff;border-radius:6px;padding:4px 8px;cursor:pointer">\ud83d\udccb \u0646\u0633\u062e</button></div>' +
        '<div style="white-space:pre-wrap;font-size:13px;line-height:1.6;margin-top:6px;color:#1f2937">' + esc(text) + '</div></div>');
      const b = d.querySelector('button');
      b.onclick = function() { copy(text, b); };
      return d;
    }
    box.querySelector('.go').onclick = async function(e) {
      e.target.disabled = true;
      res.textContent = '\u23f3 \u062c\u0627\u0631\u064a \u062a\u0648\u0644\u064a\u062f \u062d\u0642\u064a\u0628\u0629 \u0627\u0644\u0628\u064a\u0639...';
      try {
        const r = await fetch('/api/sales-kit', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(init),
        });
        const k = await r.json();
        if (k.error) throw new Error(k.error);
        res.innerHTML = '';
        res.append(
          sec('\ud83c\udfa3 \u0647\u0648\u0643\u0627\u062a \u062e\u0627\u0637\u0641\u0629 (\u0623\u0648\u0644 \u0633\u0637\u0631)', k.hooks.join('\n')),
          sec('\ud83d\udce3 \u0625\u0639\u0644\u0627\u0646 \u0641\u064a\u0633\u0628\u0648\u0643 \u0648\u0625\u0646\u0633\u062a\u063a\u0631\u0627\u0645', k.fbAd.primary + '\n\n' + k.fbAd.headline + '\n' + k.fbAd.description),
          sec('\ud83c\udfac \u0633\u064a\u0646\u0627\u0631\u064a\u0648 \u0641\u064a\u062f\u064a\u0648 15 \u062b\u0627\u0646\u064a\u0629', k.video.map(function(v) { return '[' + v.time + '] ' + v.visual + '\n   \u0646\u0635: ' + v.textOnScreen + '\n   \u0635\u0648\u062a: ' + v.voice; }).join('\n\n')),
          sec('\ud83d\uded2 \u0635\u0641\u062d\u0629 \u0627\u0644\u0647\u0628\u0648\u0637 (Landing Page)', k.landing.headline + '\n' + k.landing.subheadline + '\n\n' + k.landing.bullets.map(function(b) { return '\u2022 ' + b; }).join('\n') + '\n\n' + k.landing.offer + '\n\n' +
            k.landing.faq.map(function(f) { return '\u0633: ' + f.q + '\n\u062c: ' + f.a; }).join('\n\n')),
          sec('\ud83d\udcde \u0633\u0643\u0631\u0628\u062a \u0645\u0643\u0627\u0644\u0645\u0629 \u062a\u0623\u0643\u064a\u062f \u0627\u0644\u0637\u0644\u0628 (COD)', k.codCallScript),
          sec('\ud83d\udee1\ufe0f \u0631\u062f\u0648\u062f \u0627\u0644\u0627\u0639\u062a\u0631\u0627\u0636\u0627\u062a', k.objections.map(function(o) { return '"' + o.objection + '"\n\u2190 ' + o.reply; }).join('\n\n'))
        );
      } catch (err) { res.textContent = '\u274c ' + err.message; }
      e.target.disabled = false;
    };
    root.appendChild(box);
  }

  window.RadarUI = {
    mount: function(root, product) {
      if (!root) return;
      root.innerHTML = '';
      calcView(root, product);
      kitView(root, product);
    },
    imageFor: async function(url) {
      try { return (await (await fetch('/api/enrich?url=' + encodeURIComponent(url))).json()).image; } catch (e) { return null; }
    }
  };
})();
