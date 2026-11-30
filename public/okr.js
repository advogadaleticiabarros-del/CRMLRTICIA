// ── Dashboard › Metas (OKR) — 30/11/2026 ────────────────────────────────────
// 3 objetivos do trimestre, cada um com seus resultados-chave: valor de agora,
// meta, barra de progresso e situação. A conta fica no servidor
// (services/okrTrimestre.ts + okrTrimestreMysql.ts); aqui só mostra.
// A meta de cada resultado pode ser mudada pelo administrador (vale só
// para aquele trimestre).

const OKR_COR = { atingido: '#2e7d4f', perto: '#b7791f', longe: '#b4443a', sem_dados: '#9a9a9a' };
const OKR_ROTULO = { atingido: 'Atingido', perto: 'Perto', longe: 'Longe', sem_dados: 'Sem dados' };

function okrNum(v) { return String(Math.round(Number(v) * 10) / 10).replace('.', ','); }
function okrFmt(unidade, v) {
  if (v == null) return '—';
  if (unidade === 'pct') return `${okrNum(v)}%`;
  if (unidade === 'dias') return `${okrNum(v)} dia${Number(v) === 1 ? '' : 's'}`;
  if (unidade === 'min') return `${okrNum(v)} min`;
  if (unidade === 'meses') return `${okrNum(v)} mês${Number(v) === 1 ? '' : 'es'}`;
  return okrNum(v);
}
function okrTrimestreVizinho(id, passo) {
  const [ano, t] = id.split('-T').map(Number);
  const n = ano * 4 + (t - 1) + passo;
  return `${Math.floor(n / 4)}-T${(n % 4) + 1}`;
}

async function dashOkr(c, trimestre) {
  const dados = await api(`/api/dashboards/okr${trimestre ? `?trimestre=${encodeURIComponent(trimestre)}` : ''}`);
  const t = dados.trimestre;
  const ehAdmin = USER?.role === 'admin';
  const [ano, num] = t.id.split('-T');

  const linhaKr = (k) => {
    const cor = OKR_COR[k.situacao];
    const metaTxt = `${k.sentido === 'menor' ? 'até' : 'pelo menos'} ${okrFmt(k.unidade, k.meta)}`;
    return `
      <div class="okr-kr" style="padding:12px 0;border-top:1px solid var(--border,#e6e1d6)">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap">
          <span style="font-size:14px;font-weight:600">${esc(k.titulo)}</span>
          <span class="badge" style="background:${cor}1f;color:${cor}">${OKR_ROTULO[k.situacao]}</span>
        </div>
        <div style="display:flex;align-items:baseline;gap:8px;margin:6px 0 6px;flex-wrap:wrap">
          <strong style="font-size:22px;color:var(--navy-deep)">${okrFmt(k.unidade, k.atual)}</strong>
          <span style="font-size:13px;color:var(--text-muted)">meta: ${metaTxt}${k.meta_padrao ? '' : ' (ajustada)'}</span>
          ${ehAdmin ? `<button class="btn-ghost btn-sm" type="button" data-okr-meta="${k.chave}" style="margin-left:auto">Mudar meta</button>` : ''}
        </div>
        <div role="progressbar" aria-label="${esc(k.titulo)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${k.progresso ?? 0}"
             style="background:var(--surface-2,#f1ede4);border-radius:6px;height:8px;overflow:hidden">
          <span style="display:block;height:100%;width:${k.progresso ?? 0}%;background:${cor}"></span>
        </div>
        <p class="sub" style="margin-top:6px;font-size:12px;line-height:1.45">${k.detalhe ? `${esc(k.detalhe)}. ` : ''}${esc(k.explicacao)}</p>
      </div>`;
  };

  c.innerHTML = `
    <div class="toolbar" style="align-items:center">
      <button class="btn-ghost" type="button" id="okr-ant" aria-label="Trimestre anterior">‹</button>
      <strong style="font-size:15px">${num}º trimestre de ${ano}</strong>
      <button class="btn-ghost" type="button" id="okr-prox" aria-label="Próximo trimestre">›</button>
      <span class="spacer"></span>
      <span style="font-size:13px;color:var(--text-muted)"><strong style="color:var(--navy-deep)">${dados.resumo.atingidos} de ${dados.resumo.total}</strong> resultados atingidos${dados.resumo.com_dados < dados.resumo.total ? ` · ${dados.resumo.total - dados.resumo.com_dados} sem dados ainda` : ''}</span>
    </div>
    <div class="cockpit-panels" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr))">
      ${dados.objetivos.map((o) => `
        <div class="card">
          <span style="font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)">Objetivo</span>
          <h3 style="margin:2px 0 4px;font-size:16px;color:var(--navy-deep)">${esc(o.titulo)}</h3>
          ${o.krs.map(linhaKr).join('')}
        </div>`).join('')}
    </div>
    <p class="sub" style="margin-top:10px;font-size:12px">Verde: meta atingida · amarelo: 70% do caminho ou mais · vermelho: abaixo disso. "Contagem de agora" vale para o momento atual, não para o trimestre inteiro.</p>`;

  $('#okr-ant').onclick = () => dashOkr(c, okrTrimestreVizinho(t.id, -1));
  $('#okr-prox').onclick = () => dashOkr(c, okrTrimestreVizinho(t.id, 1));
  c.querySelectorAll('[data-okr-meta]').forEach((b) => {
    b.onclick = async () => {
      const k = dados.objetivos.flatMap((o) => o.krs).find((x) => x.chave === b.dataset.okrMeta);
      const resp = prompt(`Nova meta para "${k.titulo}" no ${num}º trimestre de ${ano}.\nDeixe em branco para voltar à meta padrão.`, String(k.meta).replace('.', ','));
      if (resp === null) return;
      const meta = resp.trim() === '' ? null : Number(resp.replace(/\./g, '').replace(',', '.'));
      if (meta !== null && !(meta >= 0)) { toast('Meta inválida', 'error'); return; }
      try {
        await api('/api/dashboards/okr/meta', { method: 'PUT', body: JSON.stringify({ trimestre: t.id, chave: k.chave, meta }) });
        toast('Meta salva');
        dashOkr(c, t.id);
      } catch (e) { toast(e.message, 'error'); }
    };
  });
}
