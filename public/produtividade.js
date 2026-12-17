// ── Produtividade: contador de atividades e tempo trabalhado (17/12/2026) ─────
// Pedido da Jessica: "contador de atividades e tempo trabalhado, que vai para
// um painel de atividades e performance". Decisões dela: contagem automática
// com ajuste manual; cada pessoa vê o seu, a administração vê todos.
// A conta fica no servidor (services/atividades.ts); aqui só mostra.

// Sinal de presença: só quando a pessoa mexe nesta aba (mouse, teclado, toque)
// nos últimos 2 minutos e a aba está visível. Aba esquecida aberta não conta.
(function sinalDePresenca() {
  let ultimaInteracao = 0;
  const marcar = () => { ultimaInteracao = Date.now(); };
  ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'].forEach((ev) =>
    window.addEventListener(ev, marcar, { passive: true, capture: true }));
  setInterval(() => {
    if (typeof TOKEN === 'undefined' || !TOKEN) return;
    if (document.visibilityState !== 'visible' || Date.now() - ultimaInteracao > 120_000) return;
    fetch('/api/atividade/presenca', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }, body: '{}', keepalive: true,
    }).catch(() => { /* sem rede: o minuto só não conta */ });
  }, 60_000);
})();

const PROD_TIPOS_AJUSTE = [
  ['audiencia', 'Audiência'], ['reuniao', 'Reunião'], ['diligencia', 'Diligência'], ['atendimento', 'Atendimento'],
  ['peca', 'Peça (fora do CRM)'], ['estudo', 'Estudo'], ['deslocamento', 'Deslocamento'], ['outro', 'Outro'],
];

function prodHoras(min) {
  const m = Math.round(Number(min) || 0);
  const h = Math.floor(m / 60);
  return h ? `${h}h${String(m % 60).padStart(2, '0')}` : `${m} min`;
}
function prodHoje() { return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10); }
function prodMenosDias(dia, n) { return new Date(new Date(`${dia}T12:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10); }
function prodDiaBr(dia) { const [, m, d] = String(dia).split('-'); return `${d}/${m}`; }

function prodPeriodo(chave) {
  const ate = prodHoje();
  if (chave === 'hoje') return { de: ate, ate };
  if (chave === '30') return { de: prodMenosDias(ate, 29), ate };
  if (chave === 'mes') return { de: `${ate.slice(0, 8)}01`, ate };
  return { de: prodMenosDias(ate, 6), ate };
}

async function dashProdutividade(c, estado = {}) {
  const ehAdmin = USER?.role === 'admin';
  const chave = estado.periodo || '7';
  const p = prodPeriodo(chave);
  const pessoa = estado.pessoa || '';
  const qs = `de=${p.de}&ate=${p.ate}${pessoa ? `&user_id=${pessoa}` : ''}`;
  const [d, equipe, claude] = await Promise.all([
    api(`/api/atividade/painel?${qs}`),
    ehAdmin ? api(`/api/atividade/equipe?de=${p.de}&ate=${p.ate}`).catch(() => null) : null,
    ehAdmin ? api(`/api/atividade/claude?de=${p.de}&ate=${p.ate}`).catch(() => null) : null,
  ]);
  const t = d.tempo; const pr = d.producao; const pz = d.prazos; const ef = d.eficiencia;
  const rot = d.rotulos || {};
  const maxDia = Math.max(60, ...((Array.isArray(t.dias) ? t.dias : []).map((x) => x.minutos)));

  const opcoesPeriodo = [['hoje', 'Hoje'], ['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês']]
    .map(([k, l]) => `<option value="${k}"${k === chave ? ' selected' : ''}>${l}</option>`).join('');
  const opcoesPessoa = equipe ? `<select id="prod-pessoa" aria-label="Pessoa">
      <option value="">Eu</option>
      ${equipe.equipe.filter((u) => u.userId !== USER.id).map((u) => `<option value="${u.userId}"${String(u.userId) === String(pessoa) ? ' selected' : ''}>${esc(u.nome)}</option>`).join('')}
    </select>` : '';

  const dias = Array.isArray(t.dias) ? t.dias : [];
  const barrasDias = dias.length ? dias.map((x) => `
      <div style="display:grid;grid-template-columns:52px 1fr 150px;gap:10px;align-items:center;font-size:13px;margin:4px 0">
        <span style="color:var(--text-muted)">${prodDiaBr(x.dia)}</span>
        <span style="background:var(--surface-2,#f1ede4);border-radius:5px;height:10px;overflow:hidden" role="img" aria-label="${prodHoras(x.minutos)} em ${prodDiaBr(x.dia)}">
          <span style="display:block;height:100%;width:${Math.round((x.minutos / maxDia) * 100)}%;background:var(--gold)"></span>
        </span>
        <span><strong>${prodHoras(x.minutos)}</strong>${x.inicio ? ` <small style="color:var(--text-muted)">${x.inicio}–${x.fim}</small>` : ''}</span>
      </div>`).join('') : '<div class="empty" style="padding:16px">Nenhum tempo registrado no período.</div>';

  const porTipo = Object.entries(pr.porTipo || {}).map(([k, v]) => ({ label: rot[k] || k, value: v }));
  const casos = (t.porCaso || []).map((x) => `<div class="mini-row"${x.caseId ? ` style="cursor:pointer" data-caso="${x.caseId}"` : ''}>
      <span><strong>${esc(x.cliente || 'Caso #' + x.caseId)}</strong>${x.titulo ? ` — ${esc(x.titulo)}` : ''}${x.numero ? `<br><small style="color:var(--text-muted)">${esc(x.numero)}</small>` : ''}</span>
      <strong>${prodHoras(x.minutos)}</strong></div>`);
  const ajustes = (d.ajustes || []).map((a) => `<div class="mini-row">
      <span>${prodDiaBr(a.dia)} · <strong>${esc((PROD_TIPOS_AJUSTE.find(([k]) => k === a.tipo) || [a.tipo, a.tipo])[1])}</strong>${a.descricao ? ` — ${esc(a.descricao)}` : ''}${a.caseId ? ` <small style="color:var(--text-muted)">(caso #${a.caseId})</small>` : ''}</span>
      <span style="display:flex;gap:8px;align-items:center"><strong>${prodHoras(a.minutos)}</strong>
      <button class="btn-ghost btn-sm" type="button" data-apagar-ajuste="${a.id}" aria-label="Apagar lançamento">Apagar</button></span></div>`);

  const tabelaEquipe = equipe && !pessoa ? `
    <div class="card" style="padding:18px;margin-bottom:16px">
      <strong style="color:var(--navy)">Equipe no período</strong>
      <div style="overflow-x:auto;margin-top:12px"><table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="text-align:left;color:var(--text-muted)">
          <th style="padding:6px">Pessoa</th><th>Tempo</th><th>Média/dia</th><th>Atividades</th><th>Peças</th><th>Pelo Claude</th><th>Prazos no prazo</th><th>Vencidos abertos</th><th>Ativ./hora</th>
        </tr></thead>
        <tbody>${equipe.equipe.map((u) => `<tr style="border-top:1px solid var(--border-soft)">
          <td style="padding:6px"><a href="#" data-ver-pessoa="${u.userId}">${esc(u.nome)}</a></td>
          <td>${prodHoras(u.minutosTotal)}</td><td>${prodHoras(u.mediaPorDia)}</td><td>${u.atividades}</td><td>${u.pecas}</td><td>${u.viaClaude}</td>
          <td>${u.prazosNoPrazo == null ? '—' : u.prazosNoPrazo + '%'}</td>
          <td style="${u.prazosVencidosAbertos ? 'color:var(--red);font-weight:600' : ''}">${u.prazosVencidosAbertos}</td>
          <td>${String(u.atividadesPorHora).replace('.', ',')}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>` : '';

  const tabelaClaude = claude && claude.ferramentas && claude.ferramentas.length && !pessoa ? `
    <div class="card" style="padding:18px;margin-bottom:16px">
      <strong style="color:var(--navy)">Desempenho do Claude (MCP) no período</strong>
      <p class="sub" style="font-size:12px;margin-top:4px">Tempo de resposta do CRM a cada ferramenta. Meta: consulta em menos de 1 s; acima de 2 s aparece como lenta.</p>
      <div style="overflow-x:auto;margin-top:10px"><table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="text-align:left;color:var(--text-muted)"><th style="padding:6px">Ferramenta</th><th>Chamadas</th><th>Erros</th><th>Mediana</th><th>95% abaixo de</th></tr></thead>
        <tbody>${claude.ferramentas.map((f) => `<tr style="border-top:1px solid var(--border-soft)">
          <td style="padding:6px">${esc(f.ferramenta)}${f.lenta ? ' <span class="badge" style="background:#b4443a1f;color:#b4443a">Lenta</span>' : ''}</td>
          <td>${f.chamadas}</td><td style="${f.erros ? 'color:var(--red)' : ''}">${f.erros}</td>
          <td>${(f.medianaMs / 1000).toFixed(1).replace('.', ',')} s</td><td>${(f.p95Ms / 1000).toFixed(1).replace('.', ',')} s</td></tr>`).join('')}</tbody>
      </table></div>
    </div>` : '';

  c.innerHTML = `
    <div class="toolbar" style="align-items:center;gap:10px;flex-wrap:wrap">
      <select id="prod-periodo" aria-label="Período">${opcoesPeriodo}</select>
      ${opcoesPessoa}
      <span style="font-size:13px;color:var(--text-muted)">${prodDiaBr(p.de)} a ${prodDiaBr(p.ate)}</span>
      <span class="spacer"></span>
      <button class="btn-primary btn-sm" type="button" id="prod-lancar">Lançar tempo fora do CRM</button>
    </div>
    <p class="sub" style="font-size:12px;margin:6px 0 14px">O tempo é contado sozinho quando você trabalha no CRM ou pelo Claude (pausas de até 10 min contam). Audiência, reunião e diligência você lança à mão.</p>
    <div class="kpi-grid">
      ${kpi('Tempo trabalhado', prodHoras(t.minutosTotal))}
      ${kpi('Média por dia trabalhado', prodHoras(t.mediaPorDiaTrabalhado))}
      ${kpi('Atividades', pr.total)}
      ${kpi('Peças', pr.porTipo?.peca || 0)}
      ${kpi('Prazos cumpridos no prazo', pz.percentualNoPrazo == null ? '—' : pz.percentualNoPrazo + '%', pz.percentualNoPrazo != null && pz.percentualNoPrazo < 100 ? 'amber' : '')}
      ${kpi('Prazos vencidos em aberto', pz.vencidosAbertos, pz.vencidosAbertos ? 'red' : '')}
      ${kpi('Feito pelo Claude', ef.percentualViaClaude == null ? '—' : ef.percentualViaClaude + '%')}
      ${kpi('Atividades por hora', String(ef.atividadesPorHora).replace('.', ','))}
    </div>
    ${tabelaEquipe}
    ${chartCard('Tempo por dia (início e fim da jornada)', barrasDias)}
    ${chartCard(`Origem do tempo: CRM ${prodHoras(t.porOrigem.tela)} · Claude ${prodHoras(t.porOrigem.claude)} · lançado à mão ${prodHoras(t.minutosAjustados)}${t.percentualEmCasos != null ? ` · ${t.percentualEmCasos}% em casos` : ''}`,
      chartHBars(porTipo))}
    ${miniList('Tempo por caso (os 10 com mais tempo)', casos.length ? casos : ['<div class="mini-row"><span>Nenhum tempo ligado a caso no período.</span></div>'])}
    ${miniList('Tempo lançado à mão', ajustes.length ? ajustes : ['<div class="mini-row"><span>Nada lançado no período.</span></div>'])}
    ${tabelaClaude}`;

  const recarregar = (mud = {}) => dashProdutividade(c, { periodo: chave, pessoa, ...mud });
  $('#prod-periodo').onchange = (e) => recarregar({ periodo: e.target.value });
  const sel = $('#prod-pessoa'); if (sel) sel.onchange = (e) => recarregar({ pessoa: e.target.value });
  c.querySelectorAll('[data-ver-pessoa]').forEach((a) => { a.onclick = (e) => { e.preventDefault(); recarregar({ pessoa: a.dataset.verPessoa }); }; });
  c.querySelectorAll('[data-caso]').forEach((el) => { el.onclick = () => caseDetail(el.dataset.caso, () => recarregar()); });
  c.querySelectorAll('[data-apagar-ajuste]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('Apagar este lançamento de tempo?')) return;
      try { await api(`/api/atividade/ajustes/${b.dataset.apagarAjuste}`, { method: 'DELETE' }); toast('Lançamento apagado'); recarregar(); } catch (err) { toast(err.message || 'Erro ao apagar', 'error'); }
    };
  });
  $('#prod-lancar').onclick = () => prodFormLancar(() => recarregar(), pessoa);
}

function prodFormLancar(depois, pessoa) {
  const fundo = document.createElement('div');
  fundo.className = 'modal-backdrop';
  fundo.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px';
  fundo.innerHTML = `
    <form class="card" style="padding:20px;max-width:420px;width:100%" role="dialog" aria-modal="true" aria-labelledby="prod-tit">
      <h3 id="prod-tit" style="margin:0 0 12px">Lançar tempo fora do CRM</h3>
      <label style="display:block;font-size:13px;margin-bottom:8px">Dia<input type="date" name="dia" required value="${prodHoje()}" max="${prodHoje()}" style="width:100%"></label>
      <label style="display:block;font-size:13px;margin-bottom:8px">O que foi feito<select name="tipo" style="width:100%">${PROD_TIPOS_AJUSTE.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <div style="display:flex;gap:10px">
        <label style="flex:1;font-size:13px">Horas<input type="number" name="horas" min="0" max="16" value="1" style="width:100%"></label>
        <label style="flex:1;font-size:13px">Minutos<input type="number" name="min" min="0" max="59" value="0" style="width:100%"></label>
      </div>
      <label style="display:block;font-size:13px;margin:8px 0">Nº do caso no CRM (opcional)<input type="number" name="caso" min="1" style="width:100%"></label>
      <label style="display:block;font-size:13px;margin-bottom:12px">Descrição (opcional)<input type="text" name="descricao" maxlength="255" style="width:100%" placeholder="Ex.: audiência de conciliação"></label>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn-ghost" data-fechar>Cancelar</button>
        <button type="submit" class="btn-primary">Lançar</button>
      </div>
    </form>`;
  document.body.appendChild(fundo);
  const fechar = () => fundo.remove();
  fundo.querySelector('[data-fechar]').onclick = fechar;
  fundo.addEventListener('click', (e) => { if (e.target === fundo) fechar(); });
  fundo.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  fundo.querySelector('input[name=dia]').focus();
  fundo.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const minutos = (Number(f.horas.value) || 0) * 60 + (Number(f.min.value) || 0);
    if (minutos < 1) { toast('Informe a duração', 'error'); return; }
    try {
      await api('/api/atividade/ajustes', { method: 'POST', body: JSON.stringify({
        dia: f.dia.value, minutos, tipo: f.tipo.value, case_id: Number(f.caso.value) || null,
        descricao: f.descricao.value.trim() || null, user_id: pessoa ? Number(pessoa) : undefined,
      }) });
      toast('Tempo lançado'); fechar(); depois();
    } catch (err) { toast(err.message || 'Erro ao lançar', 'error'); }
  };
}
