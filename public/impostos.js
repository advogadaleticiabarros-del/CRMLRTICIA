// ── Financeiro → Impostos (reforma tributária) ─────────────────────────────
// Pedido da Jessica (17/12/2026): "construa tudo, deve ser ligado em todas as
// áreas do CRM, tudo que envolve recebimentos". A Dra. terá dois CNPJs em 2027:
// a pessoa física (CNPJ técnico) e a sociedade individual de advocacia.
// Esta tela mostra o perfil fiscal, o imposto a reservar no mês por CNPJ, cada
// recebimento de TODAS as áreas (mesma lista do A Receber) com o CNPJ que
// recebe, a natureza e a NFS-e, as despesas com crédito, o calendário fiscal, as
// alíquotas e a cláusula para contratos.
// Usa os globais de app.js (api, esc, money, kpi, toast, fmtDate, TOKEN, API, USER).
// Servidor: src/routes/fiscal.ts; regras: src/services/fiscal/regrasFiscais.ts.
(function () {
  const INCIDE = {
    sim: ['Reservar', 'var(--red)'], nao: ['Não incide', 'var(--text-muted)'], controverso: ['À parte (sucumbência)', '#b8860b'],
    no_das: ['No DAS', 'var(--navy)'], teste: ['2026: teste', 'var(--text-muted)'],
  };
  const CLAUSULA = 'CLÁUSULA — TRIBUTOS. Os honorários ajustados neste contrato não incluem a Contribuição sobre Bens e Serviços (CBS) e o Imposto sobre Bens e Serviços (IBS) instituídos pela Emenda Constitucional nº 132/2023 e pela Lei Complementar nº 214/2025, que serão destacados no documento fiscal e acrescidos ao valor devido, nas alíquotas vigentes na data do fato gerador. Criado tributo novo ou alterada a alíquota dos existentes sobre os serviços objeto deste contrato, os valores serão ajustados na mesma proporção, a partir da vigência da alteração.';

  async function finImpostos(c) {
    const isAdmin = (typeof USER !== 'undefined' && USER && USER.role === 'admin');
    const mesAtual = new Date().toISOString().slice(0, 7);
    c.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:end;flex-wrap:wrap;gap:10px;margin:8px 0">
        <div><label style="display:block;font-size:11px;color:var(--text-muted);margin-bottom:2px">Mês (fato gerador)</label>
          <input type="month" id="imp-mes" value="${mesAtual}"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn-sm" id="imp-csv">Baixar planilha do contador</button>
          ${isAdmin ? '<button class="btn-sm" id="imp-aviso">Enviar resumo no WhatsApp do escritório</button>' : ''}
        </div>
      </div>
      <p class="sub" style="margin:0 0 12px">Reforma tributária: a partir de 2027 a CBS (10,4%) e o IBS (0,1%) incidem sobre os honorários, com 30% de desconto para advocacia (LC 214/2025, art. 127). Os valores aqui são estimativas para reservar o dinheiro; quem fecha a guia é o contador.</p>
      <div id="imp-perfil"></div>
      <div id="imp-resumo"></div>
      <div id="imp-cal"></div>
      <div class="card" style="margin:16px 0"><div style="padding:12px 16px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Recebimentos do mês — todas as áreas</strong>
        <small style="color:var(--text-muted);margin-left:6px">contratos, propostas, parceria, acordos, êxito/RPV, sucumbência, dativo e correspondente. Corrija o CNPJ, a natureza ou informe a NFS-e; salva sozinho.</small></div>
        <div id="imp-itens" style="overflow-x:auto"></div></div>
      <div class="card" style="margin:16px 0"><div style="padding:12px 16px;border-bottom:1px solid var(--border)"><strong style="color:var(--navy)">Despesas da empresa no mês — crédito de CBS/IBS</strong>
        <small style="color:var(--text-muted);margin-left:6px">marque as contas cuja nota veio com CBS/IBS (aluguel, software, equipamento). Só vale para CNPJ fora do DAS.</small></div>
        <div id="imp-desp" style="overflow-x:auto"></div></div>
      <div id="imp-aliq"></div>
      <div class="card" style="margin:16px 0;padding:14px 16px">
        <strong style="color:var(--navy)">Cláusula de tributos para contratos e propostas (a partir de 2027)</strong>
        <p style="font-size:13px;margin:8px 0;white-space:pre-wrap">${esc(CLAUSULA)}</p>
        <button class="btn-sm" id="imp-clausula">Copiar cláusula</button>
        <small style="color:var(--text-muted);margin-left:8px">Revisar com a Dra. antes de usar no modelo de contrato.</small>
      </div>`;

    let dados = null; let perfil = null;
    const opt = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

    const renderPerfil = () => {
      $('#imp-perfil').innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px">${perfil.emitentes.map((e) => `
        <div class="card" style="padding:14px 16px" data-em="${e.id}">
          <div style="font-size:12px;color:var(--gold);font-weight:700">${e.tipo === 'pf' ? 'Pessoa física — CNPJ técnico' : 'Sociedade individual de advocacia'}</div>
          <label style="display:block;margin-top:8px;font-size:12px">Nome<input data-f="nome" value="${esc(e.nome)}" ${isAdmin ? '' : 'disabled'} style="width:100%"></label>
          <label style="display:block;margin-top:6px;font-size:12px">CNPJ<input data-f="documento" value="${esc(e.documento || '')}" placeholder="ainda não informado" ${isAdmin ? '' : 'disabled'} style="width:100%"></label>
          <label style="display:block;margin-top:6px;font-size:12px">Regime<select data-f="regime" ${isAdmin ? '' : 'disabled'} style="width:100%">${opt(dados.rotulos.regime, e.regime)}</select></label>
          <label style="display:block;margin-top:6px;font-size:12px">${e.tipo === 'pf' ? 'Começa a valer em' : 'Data de abertura do CNPJ'}<input type="date" data-f="inicio" value="${esc(e.inicio || '')}" ${isAdmin ? '' : 'disabled'} style="width:100%"></label>
          <label style="display:flex;gap:6px;align-items:center;margin-top:6px;font-size:12px"><input type="checkbox" data-f="reducao30" ${e.reducao30 ? 'checked' : ''} ${isAdmin ? '' : 'disabled'}> Desconto de 30% (advocacia, art. 127)</label>
          ${e.tipo === 'sociedade' && !e.inicio ? '<p style="font-size:12px;color:#b8860b;margin:6px 0 0">Sem data de abertura: tudo continua na pessoa física.</p>' : ''}
          ${isAdmin ? '<button class="btn-sm btn-gold" data-salvar style="margin-top:8px">Salvar</button>' : ''}
        </div>`).join('')}</div>`;
      $('#imp-perfil').querySelectorAll('[data-salvar]').forEach((b) => b.onclick = async () => {
        const card = b.closest('[data-em]');
        const body = {};
        card.querySelectorAll('[data-f]').forEach((i) => { body[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; });
        try { await api(`/api/fiscal/emitentes/${card.dataset.em}`, { method: 'PUT', body: JSON.stringify(body) }); toast('Perfil fiscal salvo'); await carregar(); }
        catch (e) { toast(e.message, 'error'); }
      });
    };

    const renderResumo = () => {
      const a = dados.aliquotas;
      $('#imp-resumo').innerHTML = `
        <div class="card" style="padding:16px 18px;margin:14px 0">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><strong style="color:var(--navy)">Imposto a reservar — ${esc(dados.mes.split('-').reverse().join('/'))}</strong>
            <small style="color:var(--text-muted)">CBS ${a.cbs.toLocaleString('pt-BR')}% + IBS ${a.ibs.toLocaleString('pt-BR')}% · ${esc(a.fonte)}${a.estimativa ? ' (estimada)' : ''}</small></div>
          <div class="kpi-grid" style="margin-top:10px">
            ${kpi('Total a reservar (CBS/IBS)', money(dados.total_reservar), 'money')}
            ${kpi('Sucumbência — à parte', money(dados.total_controverso), 'money')}
            ${kpi('Recebimentos sem NFS-e', String(dados.sem_nfse))}
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;margin-top:12px">${dados.emitentes.map((r) => `
            <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
              <strong>${esc(r.emitente.nome)}</strong><br><small style="color:var(--text-muted)">${esc(dados.rotulos.regime[r.emitente.regime])}</small>
              <table style="width:100%;font-size:13px;margin-top:6px">
                <tr><td>Recebido no mês</td><td style="text-align:right">${money(r.recebido)}</td></tr>
                <tr><td>Base tributável</td><td style="text-align:right">${money(r.base)}</td></tr>
                <tr><td>CBS / IBS</td><td style="text-align:right">${money(r.cbs)} / ${money(r.ibs)}</td></tr>
                ${r.credito_estimado ? `<tr><td>Créditos das despesas</td><td style="text-align:right">− ${money(r.credito_estimado)}</td></tr>` : ''}
                <tr><td><strong>Reservar</strong></td><td style="text-align:right"><strong>${money(r.reservar)}</strong></td></tr>
                ${r.no_das ? `<tr><td>Base paga no DAS</td><td style="text-align:right">${money(r.no_das)}</td></tr>` : ''}
                ${r.sucumbencia_controversa ? `<tr><td>Sucumbência (à parte)</td><td style="text-align:right">${money(r.sucumbencia_controversa)}</td></tr>` : ''}
              </table>
              ${r.sem_nfse ? `<p style="color:var(--red);font-size:12px;margin:6px 0 0">${r.sem_nfse} ${plural(r.sem_nfse, 'recebimento(s)', { semNumero: true })} sem nota fiscal.</p>` : ''}
              ${r.alerta_lucros ? '<p style="color:#b8860b;font-size:12px;margin:6px 0 0">Acima de R$ 50 mil no mês: lucro distribuído ao sócio acima disso tem 10% de IR retido (Lei 15.270/2025).</p>' : ''}
            </div>`).join('')}</div>
          ${dados.sem_data ? `<p class="sub" style="margin-top:8px">${dados.sem_data} ${plural(dados.sem_data, 'recebimento(s)', { semNumero: true })} ainda sem data (ex.: dativo na lista da Sefaz) entram no mês em que forem pagos.</p>` : ''}
        </div>`;
    };

    const renderCal = () => {
      $('#imp-cal').innerHTML = dados.calendario.length ? `
        <div class="card" style="padding:14px 16px;margin:14px 0"><strong style="color:var(--navy)">Calendário fiscal</strong>
          <ul style="margin:8px 0 0;padding-left:18px;font-size:13px">${dados.calendario.map((e) => `<li style="margin:4px 0"><strong>${fmtDate(e.data + 'T12:00')}</strong> — ${esc(e.titulo)}<br><small style="color:var(--text-muted)">${esc(e.detalhe)}</small></li>`).join('')}</ul></div>` : '';
    };

    const salvarClass = async (fonte, id, patch) => {
      try { await api(`/api/fiscal/classificacao/${fonte}/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }); toast('Salvo'); await carregar(); }
      catch (e) { toast(e.message, 'error'); }
    };

    const renderItens = () => {
      const ems = perfil.emitentes;
      $('#imp-itens').innerHTML = dados.itens.length ? `
        <table><thead><tr><th>Fato gerador</th><th>Descrição</th><th>Cliente</th><th>Valor</th><th>CNPJ que recebe</th><th>Natureza</th><th>NFS-e</th><th>CBS/IBS</th></tr></thead>
        <tbody>${dados.itens.map((x) => {
          const [rot, cor] = INCIDE[x.tributos.incide] || [x.tributos.incide, ''];
          return `<tr data-it="${esc(x.fonte)}:${x.id}">
            <td style="white-space:nowrap">${x.fato_gerador ? fmtDate(x.fato_gerador + 'T12:00') : '—'}${x.recebido ? '<br><small style="color:var(--green)">recebido</small>' : ''}</td>
            <td><strong>${esc(x.descricao || '—')}</strong>${x.processo ? `<br><small style="color:var(--text-muted)">${esc(x.processo)}</small>` : ''}</td>
            <td>${esc(x.cliente || '—')}</td>
            <td style="white-space:nowrap">${money(x.valor)}</td>
            <td><select data-campo="emitente_id">${ems.map((e) => `<option value="${e.id}" ${x.emitente && x.emitente.id === e.id ? 'selected' : ''}>${e.tipo === 'pf' ? 'Pessoa física' : 'Sociedade'}</option>`).join('')}</select>${x.emitente_auto ? '<br><small style="color:var(--text-muted)">automático</small>' : ''}</td>
            <td><select data-campo="natureza">${opt(dados.rotulos.natureza, x.natureza)}</select>${x.natureza_auto ? '<br><small style="color:var(--text-muted)">automático</small>' : ''}</td>
            <td><input data-campo="nfse_numero" value="${esc(x.nfse_numero || '')}" placeholder="nº" style="width:90px"></td>
            <td style="white-space:nowrap" title="${esc(x.tributos.observacao)}"><strong style="color:${cor}">${money(x.tributos.total || (x.tributos.incide === 'controverso' ? 0 : 0))}</strong><br><small style="color:${cor}">${rot}${x.tributos.incide === 'controverso' ? ' · ' + money(x.tributos.cbs + x.tributos.ibs) : ''}</small></td>
          </tr>`;
        }).join('')}</tbody></table>`
        : '<div class="empty">Nenhum recebimento com fato gerador neste mês.</div>';
      $('#imp-itens').querySelectorAll('[data-campo]').forEach((el) => el.onchange = () => {
        const [fonte, id] = el.closest('[data-it]').dataset.it.split(':');
        salvarClass(fonte, id, { [el.dataset.campo]: el.dataset.campo === 'emitente_id' ? Number(el.value) : el.value });
      });
    };

    const renderDesp = () => {
      const ems = perfil.emitentes;
      $('#imp-desp').innerHTML = dados.despesas.length ? `
        <table><thead><tr><th>Data</th><th>Despesa</th><th>Valor</th><th>CNPJ</th><th>Nota com CBS/IBS (crédito)</th></tr></thead>
        <tbody>${dados.despesas.map((d) => `<tr data-dp="${d.id}">
          <td>${d.data ? fmtDate(d.data + 'T12:00') : '—'}</td><td>${esc(d.descricao || '—')}</td><td>${money(d.valor)}</td>
          <td><select data-campo="emitente_id">${ems.map((e) => `<option value="${e.id}" ${d.emitente_id === e.id ? 'selected' : ''}>${e.tipo === 'pf' ? 'Pessoa física' : 'Sociedade'}</option>`).join('')}</select></td>
          <td><input type="checkbox" data-campo="com_credito" ${d.com_credito ? 'checked' : ''}></td></tr>`).join('')}</tbody></table>`
        : '<div class="empty">Nenhuma despesa da empresa paga neste mês.</div>';
      $('#imp-desp').querySelectorAll('[data-campo]').forEach((el) => el.onchange = () => {
        const id = el.closest('[data-dp]').dataset.dp;
        salvarClass('despesa', id, { [el.dataset.campo]: el.type === 'checkbox' ? el.checked : Number(el.value) });
      });
    };

    const renderAliq = () => {
      $('#imp-aliq').innerHTML = `
        <div class="card" style="padding:14px 16px;margin:14px 0"><strong style="color:var(--navy)">Alíquotas por ano</strong>
          <small style="color:var(--text-muted);margin-left:6px">sem o desconto de 30%. De 2029 em diante ainda não foram fixadas: ${isAdmin ? 'atualize aqui quando sair a norma' : 'o administrador atualiza quando sair a norma'}.</small>
          <table style="margin-top:8px;font-size:13px"><thead><tr><th>Ano</th><th>CBS %</th><th>IBS %</th><th>Fonte</th></tr></thead>
          <tbody>${perfil.aliquotas.map((a) => `<tr data-ano="${a.ano}"><td>${a.ano}</td>
            <td>${isAdmin && a.ano >= 2029 ? `<input data-a="cbs" value="${a.cbs}" style="width:70px">` : a.cbs.toLocaleString('pt-BR')}</td>
            <td>${isAdmin && a.ano >= 2029 ? `<input data-a="ibs" value="${a.ibs}" style="width:70px">` : a.ibs.toLocaleString('pt-BR')}</td>
            <td><small>${esc(a.fonte)}${a.estimativa ? ' · estimada' : ''}</small></td></tr>`).join('')}</tbody></table>
          ${isAdmin ? '<button class="btn-sm" id="imp-aliq-salvar" style="margin-top:8px">Salvar alíquotas de 2029 em diante</button>' : ''}
        </div>`;
      const b = $('#imp-aliq-salvar');
      if (b) b.onclick = async () => {
        const body = {};
        $('#imp-aliq').querySelectorAll('[data-ano]').forEach((tr) => {
          const ins = tr.querySelectorAll('[data-a]');
          if (!ins.length) return;
          body[tr.dataset.ano] = {}; ins.forEach((i) => { body[tr.dataset.ano][i.dataset.a] = String(i.value).replace(',', '.'); });
        });
        try { await api('/api/fiscal/aliquotas', { method: 'PUT', body: JSON.stringify(body) }); toast('Alíquotas salvas'); await carregar(); }
        catch (e) { toast(e.message, 'error'); }
      };
    };

    const carregar = async () => {
      const mes = $('#imp-mes').value || mesAtual;
      [dados, perfil] = await Promise.all([api('/api/fiscal/resumo?mes=' + encodeURIComponent(mes)), api('/api/fiscal/emitentes')]);
      renderPerfil(); renderResumo(); renderCal(); renderItens(); renderDesp(); renderAliq();
    };

    $('#imp-mes').onchange = carregar;
    $('#imp-clausula').onclick = async () => { try { await navigator.clipboard.writeText(CLAUSULA); toast('Cláusula copiada'); } catch { toast('Não deu para copiar; selecione o texto', 'error'); } };
    $('#imp-csv').onclick = async () => {
      const mes = $('#imp-mes').value || mesAtual;
      try {
        const res = await fetch(API + '/api/fiscal/contador.csv?mes=' + encodeURIComponent(mes), { headers: { Authorization: `Bearer ${TOKEN}` } });
        if (!res.ok) throw new Error('Não foi possível gerar a planilha');
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a'); a.href = url; a.download = `impostos-${mes}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (e) { toast(e.message, 'error'); }
    };
    const av = $('#imp-aviso');
    if (av) av.onclick = async () => {
      try { const r = await api('/api/fiscal/aviso-mensal', { method: 'POST', body: '{}' }); toast(r.enviado ? `Resumo de ${r.mes} enviado` : `Nada enviado (${r.mes}: só a partir de 2027 ou WhatsApp desconectado)`); }
      catch (e) { toast(e.message, 'error'); }
    };
    await carregar();
  }

  window.finImpostos = finImpostos;
})();
