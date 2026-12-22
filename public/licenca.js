// Aviso da assinatura no topo da tela (CRM vendido pela Satelis, 22/12/2026).
// No CRM da Dra. Letícia a resposta é "modo casa" e nada aparece.
(function () {
  'use strict';
  let ultimo = '';

  async function conferir() {
    try {
      if (typeof TOKEN === 'undefined' || !TOKEN) return;
      const r = await fetch('/api/licenca', { headers: { Authorization: `Bearer ${TOKEN}` } });
      if (!r.ok) return;
      const l = await r.json();
      mostrar(l.modo === 'casa' ? null : l);
    } catch { /* sem rede: tenta de novo na próxima volta */ }
  }

  function mostrar(l) {
    const lim = l && l.limites ? l.limites.ia_chamadas_mes : null;
    const quaseSemIa = lim && l.uso_ia_mes != null && l.uso_ia_mes >= lim * 0.9;
    const texto = !l ? '' : (l.aviso || (quaseSemIa
      ? (l.uso_ia_mes >= lim ? `O limite de ${lim} chamadas de IA deste mês acabou. A IA volta no dia 1º.` : `IA: ${l.uso_ia_mes} de ${lim} chamadas usadas neste mês.`)
      : ''));
    if (texto === ultimo) return;
    ultimo = texto;
    let barra = document.getElementById('aviso-licenca');
    if (!texto) { if (barra) barra.remove(); return; }
    if (!barra) {
      barra = document.createElement('div');
      barra.id = 'aviso-licenca';
      barra.setAttribute('role', 'status');
      barra.style.cssText = 'position:sticky;top:0;z-index:2000;padding:8px 16px;font-size:14px;line-height:20px;text-align:center;border-bottom:1px solid currentColor';
      document.body.prepend(barra);
    }
    const grave = l.pode_gravar === false;
    barra.style.background = grave ? 'var(--red-bg, #fdecec)' : 'var(--amber-bg, #fff6e0)';
    barra.style.color = grave ? 'var(--red, #a61b1b)' : 'var(--amber, #8a5a00)';
    barra.textContent = texto;
  }

  setTimeout(conferir, 3000);
  setInterval(conferir, 10 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferir(); });
})();
