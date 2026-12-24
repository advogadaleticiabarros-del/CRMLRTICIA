// Assistente de atendimento (22/12/2026): ligar e configurar, cofre de respostas e dados
// do WhatsApp. Regras no servidor: atendimentoAutomatico.ts, cofreRespostas.ts, dadosWhatsapp.ts.
const ASSIST_AREAS = { trabalhista: 'Trabalhista', gestante: 'Gestante', previdenciario: 'Previdenciário', familia: 'Família', consumidor: 'Consumidor', civel: 'Cível', criminal: 'Criminal', outro: 'Outros' };

async function abrirAssistente(aoSalvar) {
  const f = el(`<div>
    <div class="tabs" id="as-abas" role="tablist">
      <button type="button" class="tab active" role="tab" aria-selected="true" data-aba="config">Atendimento</button>
      <button type="button" class="tab" role="tab" aria-selected="false" data-aba="cofre">Cofre de respostas</button>
      <button type="button" class="tab" role="tab" aria-selected="false" data-aba="dados">Dados do WhatsApp</button>
    </div>
    <div id="as-corpo"></div>
  </div>`);
  const corpo = f.querySelector('#as-corpo');
  const abas = { config: (c) => assistenteConfig(c, aoSalvar), cofre: assistenteCofre, dados: assistenteDados };
  const abrir = async (qual) => {
    f.querySelectorAll('.tab').forEach((b) => { const on = b.dataset.aba === qual; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
    // Cada aba desenha na sua própria caixa: resposta atrasada de uma aba não cai em cima da outra.
    const caixa = el('<div><div class="empty">Carregando…</div></div>');
    corpo.replaceChildren(caixa);
    try { await abas[qual](caixa); } catch (e) { caixa.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
  };
  f.querySelectorAll('.tab').forEach((b) => { b.onclick = () => abrir(b.dataset.aba); });
  openModal('Assistente de atendimento', f, { cheia: true });
  await abrir('config');
}

async function assistenteConfig(caixa, aoSalvar) {
  const cf = await api('/api/atendente/automatico');
  const admin = USER?.role === 'admin';
  const f = el(`<form class="form-grid">
    <p class="sub">A Lívia escreve uma sugestão em cada conversa e a equipe envia. Ligada, ela responde sozinha as dúvidas simples de contatos novos, com a informação guardada no cofre de respostas.</p>
    <label><input type="checkbox" name="ligado" ${cf.ligado ? 'checked' : ''} ${admin ? '' : 'disabled'}> <strong>Responder sozinha</strong></label>
    <div class="form-row">
      ${field('Quando', 'horario', { value: cf.horario, options: [{ v: 'sempre', t: 'A qualquer hora' }, { v: 'fora', t: 'Só fora do expediente' }] })}
      ${field('Respostas por contato em 24 h', 'maxPorContato', { type: 'number', value: cf.maxPorContato })}
    </div>
    ${field('O que ela pode informar (endereço, horário, áreas, como funciona o atendimento)', 'informacoes', { type: 'textarea', value: cf.informacoes || '' })}
    <div class="card" style="padding:12px 14px;font-size:13px">
      <strong>Ela deixa para a equipe quando:</strong>
      <ul style="margin:6px 0 0 18px">
        <li>a pessoa já é cliente, veio por indicação ou é contato pessoal, parceiro ou parte contrária;</li>
        <li>alguém da equipe já conversou com o contato;</li>
        <li>o assunto é prazo, audiência, intimação, prisão, violência ou valores;</li>
        <li>chega foto, áudio ou documento, há reclamação ou a pessoa pede para falar com alguém;</li>
        <li>é dúvida jurídica e nenhuma fonte oficial respondeu.</li>
      </ul>
      <p style="margin:8px 0 0">Ela escreve no tom da Dra. Letícia e se apresenta como assistente virtual. Explica a regra geral; a análise do caso continua com a Dra.</p>
    </div>
    ${admin ? '<button type="submit" class="btn-primary">Salvar</button>' : '<p class="sub">Só a administradora pode ligar ou desligar.</p>'}
  </form>`);
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const b = { ligado: f.ligado.checked, horario: f.horario.value, maxPorContato: Number(f.maxPorContato.value), informacoes: f.informacoes.value };
    if (b.ligado && !cf.ligado && !(await uiConfirm('Ligar a assistente? Ela vai mandar mensagens a contatos novos sem aprovação, dentro das regras acima.'))) return;
    try { await api('/api/atendente/automatico', { method: 'PUT', body: JSON.stringify(b) }); cf.ligado = b.ligado; toast(b.ligado ? 'Assistente ligada' : 'Assistente desligada: ela só sugere'); aoSalvar?.(); }
    catch (e) { toast(e.message, 'error'); }
  };
  caixa.replaceChildren(f);
}

const ASSIST_SITUACAO = { nova: ['Para conferir', 'atencao'], conferida: ['Conferida', 'ativo'], bloqueada: ['Bloqueada', 'inativo'] };

async function assistenteCofre(caixa) {
  const lista = await api('/api/atendente/cofre');
  const podeEditar = ['admin', 'advogado'].includes(USER?.role);
  const f = el(`<div>
    <p class="sub">Cada dúvida jurídica respondida fica guardada aqui com a fonte. Quando outra pessoa pergunta o mesmo, a resposta sai daqui. As que a Dra. bloquear não são mais usadas.</p>
    <div class="form-row" style="margin:12px 0">
      ${field('Buscar', 'busca')}
      ${field('Área', 'area', { options: [{ v: '', t: 'Todas' }, ...[...new Set(lista.map((i) => i.area))].map((a) => ({ v: a, t: ASSIST_AREAS[a] || a }))] })}
      ${field('Situação', 'situacao', { options: [{ v: '', t: 'Todas' }, { v: 'nova', t: 'Para conferir' }, { v: 'conferida', t: 'Conferidas' }, { v: 'bloqueada', t: 'Bloqueadas' }] })}
    </div>
    <div id="as-lista"></div>
  </div>`);
  const campo = (n) => f.querySelector(`[name="${n}"]`);
  const limpo = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const desenhar = () => {
    const q = limpo(campo('busca').value), a = campo('area').value, s = campo('situacao').value;
    const itens = lista.filter((i) => (!a || i.area === a) && (!s || i.situacao === s) && (!q || limpo(`${i.pergunta} ${i.tema} ${i.resposta}`).includes(q)));
    const alvo = f.querySelector('#as-lista');
    if (!itens.length) { alvo.innerHTML = `<div class="empty">${lista.length ? 'Nenhuma resposta com esse filtro.' : 'O cofre está vazio. Ele começa a encher na primeira dúvida jurídica que chegar pelo WhatsApp.'}</div>`; return; }
    alvo.replaceChildren(...itens.map((i) => {
      const [rot, cls] = ASSIST_SITUACAO[i.situacao] || ASSIST_SITUACAO.nova;
      const d = el(`<details class="card" style="padding:12px 14px;margin-bottom:8px">
        <summary style="cursor:pointer"><strong>${esc(i.pergunta)}</strong>
          <div class="sub" style="margin-top:4px">${esc(ASSIST_AREAS[i.area] || 'Outros')} · ${esc(i.tema)} · ${i.usos} ${i.usos === 1 ? 'uso' : 'usos'} <span class="badge ${cls}">${rot}</span></div></summary>
        <div style="margin-top:10px">
          ${field('Resposta', 'resposta', { type: 'textarea', value: i.resposta || '' })}
          <p class="sub" style="margin:8px 0">Pesquisada em ${fmtDate(i.pesquisada_em)}. ${i.fontes.map((x) => (/^https:\/\//.test(x.url) ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.titulo)}</a>` : '')).filter(Boolean).join(' · ')}</p>
          ${podeEditar ? `<div class="form-row"><button type="button" class="btn-primary btn-sm" data-s="conferida">Salvar como conferida</button>
            <button type="button" class="btn-sm" data-s="${i.situacao === 'bloqueada' ? 'nova' : 'bloqueada'}">${i.situacao === 'bloqueada' ? 'Desbloquear' : 'Não usar esta resposta'}</button></div>` : ''}
        </div></details>`);
      d.querySelectorAll('[data-s]').forEach((b) => {
        b.onclick = async () => {
          const resposta = d.querySelector('[name="resposta"]').value.trim();
          if (!resposta) { toast('Escreva a resposta', 'error'); return; }
          b.disabled = true;
          try { await api(`/api/atendente/cofre/${i.id}`, { method: 'PUT', body: JSON.stringify({ resposta, situacao: b.dataset.s }) }); i.resposta = resposta; i.situacao = b.dataset.s; toast('Salvo'); desenhar(); }
          catch (e) { b.disabled = false; toast(e.message, 'error'); }
        };
      });
      return d;
    }));
  };
  campo('busca').oninput = desenhar; campo('area').onchange = desenhar; campo('situacao').onchange = desenhar;
  caixa.replaceChildren(f); desenhar();
}

async function assistenteDados(caixa, dias = 90) {
  const d = await api(`/api/atendente/dados?dias=${dias}`);
  const kpi = (rot, v, sub = '') => `<div class="kpi"><div class="label">${rot}</div><div class="value">${v}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  const min = d.respostaMin, tempo = min === null ? '—' : min < 60 ? `${min} min` : min < 2880 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} dias`;
  const barras = (l) => chartHBars(l.map((x) => ({ label: x.label, value: x.n })));
  const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'], NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const a = d.assistente, naoInf = d.canais.find((c) => c.canal === 'nao_informado')?.novos || 0;
  const f = el(`<div>
    <div style="margin-bottom:12px;max-width:220px">${field('Período', 'dias', { value: String(dias), options: [30, 90, 180, 365].map((n) => ({ v: String(n), t: `Últimos ${n} dias` })) })}</div>
    <div class="kpi-grid">
      ${kpi('Pessoas novas', d.novos, 'procuraram o escritório')}
      ${kpi('Viraram clientes', d.viraramCliente, d.novos ? `${Math.round(d.viraramCliente / d.novos * 100)}% das novas` : '')}
      ${kpi('Primeira resposta', tempo, 'metade respondida até esse tempo')}
      ${kpi('Respondidas pela Lívia', a.sozinha, `${a.preparadas} respostas preparadas`)}
      ${kpi('Dúvidas jurídicas', d.cofre.usos, `${d.cofre.reaproveitadas} respondidas pelo cofre, sem pesquisa nova`)}
    </div>
    ${d.clientesSemTelefone ? `<p class="sub">Outras ${d.clientesSemTelefone} conversas parecem ser de quem já é cliente, mas o telefone não está na ficha. Não contam como pessoas novas: ligue cada conversa ao cliente na tela do WhatsApp.</p>` : ''}
    ${d.semClassificar ? `<p class="sub">${d.semClassificar} ${d.semClassificar === 1 ? 'conversa ainda está' : 'conversas ainda estão'} sem classificação. A rotina classifica de hora em hora.</p>` : ''}
    ${chartCard('Pessoas novas por mês', graficoMeses(d.porMes.map((m) => ({ label: `${NOMES_MES[Number(m.mes.slice(5)) - 1]}/${m.mes.slice(2, 4)}`, v: [m.novos, m.clientes] })), { titulo: 'Pessoas novas por mês', series: [{ nome: 'Novas', cor: 'var(--gold)' }, { nome: 'Viraram clientes', cor: 'var(--green)' }] }))}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:0 16px;align-items:start">
      ${chartCard('De onde vieram', `${barras(d.canais.map((c) => ({ label: `${esc(c.nome)}${c.clientes ? ` (${c.clientes} ${c.clientes === 1 ? 'cliente' : 'clientes'})` : ''}`, n: c.novos })))}${naoInf ? '<p class="sub" style="margin-top:8px">"Não informado": a pessoa não disse e não há cadastro com a origem.</p>' : ''}`)}
      ${chartCard('Assuntos', barras(d.assuntos))}
      ${chartCard('Áreas', barras(d.areas.map((x) => ({ ...x, label: ASSIST_AREAS[x.label] || x.label }))))}
      ${chartCard('Perguntas mais feitas', barras(d.cofre.perguntas.map((p) => ({ label: p.pergunta, n: Number(p.n) }))))}
      ${chartCard('Cidades', barras(d.cidades))}
      ${chartCard('Por que a Lívia deixou para a equipe', barras(a.deixou))}
    </div>
    ${chartCard('Mensagens recebidas por hora', graficoMeses(d.porHora.map((n, h) => ({ label: `${h}h`, v: [n] })), { titulo: 'Mensagens recebidas por hora do dia' }))}
    ${chartCard('Mensagens recebidas por dia da semana', graficoMeses(d.porDiaDaSemana.map((n, i) => ({ label: DIAS[i], v: [n] })), { titulo: 'Mensagens recebidas por dia da semana' }))}
    <p class="sub">${d.conversas} conversas, ${Number(d.recebidas).toLocaleString('pt-BR')} mensagens recebidas e ${Number(d.enviadas).toLocaleString('pt-BR')} enviadas no período. Família, parceiros e avisos automáticos não contam como pessoas novas.</p>
  </div>`);
  f.querySelector('[name="dias"]').onchange = (e) => assistenteDados(caixa, Number(e.target.value)).catch((x) => toast(x.message, 'error'));
  caixa.replaceChildren(f);
}
