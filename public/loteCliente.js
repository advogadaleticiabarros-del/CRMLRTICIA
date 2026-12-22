// ── Card único do cliente (produção) ────────────────────────────────────────
// Pedido da Jessica (30/10/2026): "tudo centralizado em um único card, mesmo que
// vamos fazer vários processos distintos para protocolar... documentos renomeados
// e as peças prontas para que eu revise e protocole um a um".
// Cliente com 2+ ações antes do protocolo aparece no quadro como UM card; ao clicar,
// abre esta tela: o que falta (comum a todas as ações), as ações (uma peça por
// banco) com a situação, o kit de protocolo e "Protocolar", e os documentos do
// cliente com o nome padrão. Cada ação continua abrindo a Mesa do caso.
// Usa os globais de app.js (api, esc, toast, uiPrompt, TOKEN, fmtDate). Dados em
// src/routes/lote.ts; regras em src/services/loteProducao.ts.
(function () {
  const ETAPA = {
    em_analise: 'Em análise', separacao_documentos: 'Separação de documentos', criacao_inicial: 'Criação inicial',
    revisao_inicial: 'Revisão inicial', aguardando_protocolo: 'Aguardando protocolo', protocolado: 'Protocolado', concluido: 'Concluído', recusado: 'Recusado',
  };
  const SIT = {
    faltam_documentos: ['Faltam documentos', 'grave'], em_preparo: ['Peça ainda não gerada', 'neutro'], revisar: ['Peça para revisar', 'ambar'],
    pronta: ['Pronta para protocolar', 'ok'], protocolada: ['Protocolada', 'feito'], recusada: ['Recusada', 'neutro'],
  };
  const e = (s) => (typeof esc === 'function' ? esc(s) : String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));

  async function baixar(url, nomePadrao) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } });
    if (!res.ok) { let m = 'Não foi possível gerar o kit'; try { m = (await res.json()).error || m; } catch {} throw new Error(m); }
    const cd = res.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename\*=UTF-8''([^;]+)/);
    const nome = m ? decodeURIComponent(m[1]) : nomePadrao;
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ── Colar a peça revisada ─────────────────────────────────────────────────
  // O que vem colado (Word, Jusbrasil, e-mail) vira uma lista de parágrafos com o tipo
  // (título, citação, item), o alinhamento e os trechos em negrito/itálico/sublinhado.
  // O servidor só recebe esse dado (nunca HTML) e monta o .docx no papel timbrado.
  const BLOCO = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'TR', 'UL', 'OL', 'TABLE', 'TBODY', 'THEAD', 'SECTION', 'ARTICLE', 'PRE']);
  const FORA = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'OBJECT', 'EMBED']);
  const ALINHA = { left: 'left', center: 'center', right: 'right', justify: 'justify' };
  const alinhamentoDe = (n) => ALINHA[String((n.style && n.style.textAlign) || n.getAttribute('align') || '').toLowerCase()] || '';
  // Recuo à esquerda em cm (o Word marca a citação com recuo, não com <blockquote>).
  const recuoCm = (n) => {
    const m = String((n.style && n.style.marginLeft) || '').match(/^([\d.]+)(cm|mm|pt|px|in)$/);
    if (!m) return 0;
    const v = Number(m[1]);
    return { cm: v, mm: v / 10, pt: v / 28.35, px: v / 37.8, in: v * 2.54 }[m[2]];
  };

  function blocosDoNo(raiz) {
    const out = []; let cur = null;
    const abrir = (tipo, al) => { cur = { tipo, alinhamento: al, runs: [] }; out.push(cur); };
    const andar = (n, fmt, tipo, al) => {
      if (n.nodeType === 3) {
        const t = n.nodeValue.replace(/[\s\u00a0]+/g, ' ');
        if (!t.trim() && !cur) return;
        if (!cur) abrir(tipo, al);
        cur.runs.push({ t, ...fmt });
        return;
      }
      if (n.nodeType !== 1 || FORA.has(n.tagName)) return;
      if (n.tagName === 'BR') { cur = null; return; }
      const st = n.style || {};
      const f = {
        b: !!(fmt.b || /^(B|STRONG)$/.test(n.tagName) || /bold|[6-9]00/.test(st.fontWeight || '')),
        i: !!(fmt.i || /^(I|EM)$/.test(n.tagName) || st.fontStyle === 'italic'),
        u: !!(fmt.u || n.tagName === 'U' || /underline/.test(st.textDecoration || st.textDecorationLine || '')),
      };
      if (BLOCO.has(n.tagName)) {
        const t2 = (n.dataset && n.dataset.tipo) || (/^H\d$/.test(n.tagName) ? 'titulo' : n.tagName === 'LI' ? 'item'
          : n.tagName === 'BLOCKQUOTE' || recuoCm(n) >= 2.5 ? 'citacao' : tipo);
        const al2 = alinhamentoDe(n) || al;
        cur = null;
        [...n.childNodes].forEach((c) => andar(c, f, t2, al2));
        cur = null;
        return;
      }
      [...n.childNodes].forEach((c) => andar(c, f, tipo, al));
    };
    andar(raiz, { b: false, i: false, u: false }, 'p', '');
    // Junta trechos iguais e tira espaços das pontas.
    return out.map((p) => {
      const runs = [];
      for (const r of p.runs) {
        const ult = runs[runs.length - 1];
        if (ult && ult.b === r.b && ult.i === r.i && ult.u === r.u) ult.t += r.t; else runs.push({ ...r });
      }
      if (runs.length) { runs[0].t = runs[0].t.replace(/^\s+/, ''); runs[runs.length - 1].t = runs[runs.length - 1].t.replace(/\s+$/, ''); }
      return { ...p, runs: runs.filter((r) => r.t).map((r) => ({ t: r.t, ...(r.b ? { b: true } : {}), ...(r.i ? { i: true } : {}), ...(r.u ? { u: true } : {}) })) };
    }).filter((p) => p.runs.some((r) => r.t.trim()));
  }

  const blocosDoTexto = (texto) => String(texto || '').replace(/\r/g, '').split('\n').filter((l) => l.trim()).map((l) => ({ tipo: 'p', alinhamento: '', runs: [{ t: l.trim() }] }));

  function htmlDosBlocos(blocos) {
    const run = (r) => { let h = e(r.t); if (r.u) h = `<u>${h}</u>`; if (r.i) h = `<i>${h}</i>`; if (r.b) h = `<b>${h}</b>`; return h; };
    return blocos.map((p) => `<p data-tipo="${p.tipo}" class="lc-${p.tipo}"${p.alinhamento ? ` style="text-align:${p.alinhamento}"` : ''}>${p.runs.map(run).join('')}</p>`).join('');
  }

  function abrirColar(acao, aoGuardar) {
    const caixa = el(`<div class="lote-colar">
      <p class="lote-sub">Cole aqui a peça revisada de <b>${e(acao.reu || 'esta ação')}</b> (do Word, do Jusbrasil ou de onde estiver). O CRM põe no <b>papel timbrado</b>, em Times 12, espaçamento 1,5, recuo de 2,5 cm, títulos centralizados em negrito e o fecho preso à assinatura. Ela vira a versão final e vai no kit.</p>
      <div class="lote-colar-folha" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Peça revisada" data-vazia="Clique aqui e cole (Ctrl+V)"></div>
      <div class="lote-colar-rodape"><span class="lote-colar-status" aria-live="polite"></span>
        <button type="button" class="btn-sm" data-acao="cancelar">Cancelar</button>
        <button type="button" class="btn-primary" data-acao="guardar">Guardar como versão final</button></div>
    </div>`);
    const folha = caixa.querySelector('.lote-colar-folha');
    const status = caixa.querySelector('.lote-colar-status');
    const contar = () => { const n = blocosDoNo(folha).length; status.textContent = n ? `${n} ${plural(n, 'parágrafo(s)', { semNumero: true })}` : ''; };
    folha.addEventListener('paste', (ev) => {
      ev.preventDefault();
      const html = ev.clipboardData.getData('text/html');
      const blocos = html ? blocosDoNo(new DOMParser().parseFromString(html, 'text/html').body) : blocosDoTexto(ev.clipboardData.getData('text/plain'));
      folha.innerHTML = htmlDosBlocos(blocos);
      contar();
    });
    folha.addEventListener('input', contar);
    caixa.querySelector('[data-acao="cancelar"]').onclick = () => closeModal();
    const guardar = caixa.querySelector('[data-acao="guardar"]');
    guardar.onclick = async () => {
      const paragrafos = blocosDoNo(folha);
      if (!paragrafos.length) { toast('Cole a peça antes de guardar', 'error'); return; }
      guardar.disabled = true; guardar.textContent = 'Pondo no papel timbrado…';
      try {
        const r = await api(`/api/lote/${acao.clienteId}/acao/${acao.id}/versao-final`, { method: 'POST', body: JSON.stringify({ paragrafos }) });
        closeModal(); toast(`Versão final guardada no papel timbrado: ${r.nome}. Já vai no kit.`);
        await aoGuardar();
      } catch (err) { toast(err.message, 'error'); guardar.disabled = false; guardar.textContent = 'Guardar como versão final'; }
    };
    openModal(`Peça revisada · ${acao.reu || 'ação'}`, caixa, { wide: true });
    setTimeout(() => folha.focus(), 40);
  }
  window.__loteColar = { blocosDoNo, blocosDoTexto, htmlDosBlocos };

  // Pasta inteira (30/11/2026, Jessica: "importar pasta completa para a mesa do cliente, para usar em
  // todas as produções"). Escolhe o que sobe: só documentos aceitos, até 15 MB, sem lixo do sistema
  // (oculto, desktop.ini, Thumbs.db, temporário do Word) e sem cópia repetida (mesmo nome e tamanho).
  // Repetido de documento que já está no CRM o servidor já tira da lista e do kit.
  const ACEITOS = /\.(pdf|png|jpe?g|webp|doc|docx)$/i;
  const SISTEMA = /^(desktop\.ini|thumbs\.db)$/i;
  function arquivosDaPasta(files) {
    const enviar = [], ignorados = [], vistos = new Set();
    for (const f of files) {
      const partes = String(f.webkitRelativePath || f.name).split('/');
      if (partes.some((p) => p.startsWith('.')) || SISTEMA.test(f.name) || f.name.startsWith('~$')) continue;
      if (!ACEITOS.test(f.name)) { ignorados.push({ nome: f.name, motivo: 'formato não aceito' }); continue; }
      if (f.size > 15 * 1024 * 1024) { ignorados.push({ nome: f.name, motivo: 'maior que 15 MB' }); continue; }
      const chave = `${f.name.toLowerCase()}|${f.size}`;
      if (vistos.has(chave)) { ignorados.push({ nome: f.name, motivo: 'repetido na pasta' }); continue; }
      vistos.add(chave); enviar.push(f);
    }
    return { enviar, ignorados };
  }
  window.__lotePasta = { arquivosDaPasta };

  window.mesaDoCliente = async function mesaDoCliente(clientId, aoMudar) {
    document.querySelector('.lote-cli')?.remove();
    const voltarFoco = document.activeElement;
    const ov = document.createElement('div');
    ov.className = 'lote-cli'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Card do cliente');
    ov.innerHTML = '<div class="mesa-carregando" aria-live="polite"><div class="spinner"></div><span>Abrindo o cliente…</span></div>';
    document.body.appendChild(ov); document.body.classList.add('lote-aberto');
    let lote = null, mudou = false;
    const q = (s) => ov.querySelector(s);

    function onKey(ev) {
      if (ev.key !== 'Escape' || document.querySelector('.mesa')) return;
      const modal = document.querySelector('#modal');
      if ((modal && !modal.classList.contains('hidden')) || document.querySelector('#uid-ok')) return;
      fechar();
    }
    function fechar() {
      document.removeEventListener('keydown', onKey, true);
      ov.remove(); document.body.classList.remove('lote-aberto');
      if (voltarFoco && voltarFoco.focus) try { voltarFoco.focus(); } catch {}
      if (mudou && aoMudar) aoMudar();
    }
    document.addEventListener('keydown', onKey, true);

    async function carregar() { lote = await api(`/api/lote/${clientId}`); }

    const chip = (sit) => `<span class="lote-chip lote-${SIT[sit][1]}">${SIT[sit][0]}</span>`;

    // Introdução do caso (31/10/2026, Jessica: "ao abrir o card, preciso de uma introdução do caso,
    // está muito bagunçado"): do que se trata, o relato, o próximo passo, os bancos com a situação
    // de cada um, o que falta e a conferência "uma peça por banco", tudo no primeiro bloco.
    const PROXIMO = { trava: 'grave', gerar: 'ambar', revisar: 'ambar', protocolar: 'ok', feito: 'feito' };

    function faltasHtml() {
      if (!lote.faltamComuns.length) return '<p class="lote-ok">Completos: servem a todas as ações.</p>';
      return `<ul class="lote-faltas">${lote.faltamComuns.map((f) => `<li${f.bloqueia ? ' class="lote-falta-trava"' : ''}><b>Falta: ${e(f.rotulo)}</b> <small>${e(f.motivo)}</small></li>`).join('')}</ul>`;
    }

    // Uma peça por banco (regra da Jessica, 30/10/2026): cartões RMC/RCC lidos nos extratos × ações do cliente.
    function conferenciaHtml() {
      const c = lote.conferencia;
      if (!c) return '';
      const problemas = c.problemas.filter((p) => p.tipo !== 'nao_lidos');
      if (!c.lidos) return `<p class="lote-sub lote-conf-linha">${c.problemas.length ? e(c.problemas[0].texto) : 'Nenhum cartão RMC/RCC lido nos extratos.'}</p>`;
      const reu = (id) => { const a = lote.acoes.find((x) => x.id === id); return a ? (a.reu || a.titulo || `#${id}`) : `processo #${id}`; };
      const resumo = problemas.length ? `<span class="lote-chip lote-grave">${problemas.length} ${plural(problemas.length, 'ponto(s)', { semNumero: true })} a conferir</span>` : '<span class="lote-chip lote-ok">cada banco tem a sua peça</span>';
      return `<details class="lote-conf"${problemas.length ? ' open' : ''}><summary>Cartões RMC/RCC lidos nos extratos ${resumo}</summary>
        <ul class="lote-docs">${c.bancos.map((b) => `<li><span><b>${e(b.banco)}</b>: ${e(b.contratos.map((k) => `${k.nomeTipo} nº ${k.numero || 's/nº'}`).join(', '))}</span>
          <small class="lote-bancos">${b.acoes.length ? `peça: ${b.acoes.map(reu).map(e).join(', ')}` : '<b>sem ação: precisa de uma peça própria</b>'}</small></li>`).join('')}</ul>
        ${problemas.map((p) => `<div class="lote-trava" role="alert">${e(p.texto)}</div>`).join('')}
        <p class="lote-sub">RMC e RCC do mesmo banco vão na mesma peça; de bancos diferentes, peças diferentes.</p></details>`;
    }

    // Síntese do caso inteiro (31/10/2026, segundo print da Jessica: o bloco mostrava a descrição
    // da ação do Itaú como se fosse o caso). Vem de src/services/sinteseCaso.ts: só o que foi lido
    // nos documentos (contratos do extrato de empréstimos, descontos, triagem, fatos), sem IA.
    const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const maisTexto = (txt, cls) => txt.length > 360
      ? `<details class="${cls}"><summary>${e(txt.slice(0, 340).replace(/\s+\S*$/, ''))}… <span>ler tudo</span></summary><p>${e(txt)}</p></details>`
      : `<p class="${cls}">${e(txt)}</p>`;

    function contratoHtml(k) {
      const partes = [
        k.inclusao ? `incluído em ${e(k.inclusao)}` : '',
        k.parcela ? `parcela ${brl(k.parcela)}${k.nParcelas ? ` × ${k.nParcelas}` : ''}` : '',
        k.inicio ? `desconta desde ${e(k.inicio)}${k.fim ? ` até ${e(k.fim)}` : ''}` : '',
        k.situacao ? e(k.situacao) : '',
      ].filter(Boolean);
      return `<li><b>${e(k.tipo)}</b> nº ${e(k.numero || 's/nº')}${partes.length ? `<small>${partes.join(' · ')}</small>` : ''}</li>`;
    }

    function instituicaoHtml(inst, n) {
      const acao = inst.acoes.map((id) => lote.acoes.find((a) => a.id === id)).find(Boolean);
      const sit = acao ? chip(acao.situacao) : '<span class="lote-chip lote-grave">sem ação</span>';
      const desc = inst.descontos
        ? `<p class="lote-inst-desc">Descontos lidos no benefício: <b>${brl(inst.descontos.total)}</b> em ${inst.descontos.meses} ${inst.descontos.meses === 1 ? 'mês' : 'meses'} (${e(inst.descontos.de)} a ${e(inst.descontos.ate)})${inst.descontos.estimados ? ` · mais ${inst.descontos.estimados} ${plural(inst.descontos.estimados, 'mês(es) estimado(s)', { semNumero: true })} pela parcela` : ''}</p>`
        : '';
      return `<li class="lote-inst"><div class="lote-inst-cab"><span class="lote-banco-nome" data-n="${n}">${e(inst.banco)}${acao ? `<small>${e(acao.nomeFamilia || 'tese não identificada')}</small>` : ''}</span>${sit}</div>
        ${inst.contratos.length ? `<ul class="lote-inst-contratos">${inst.contratos.map(contratoHtml).join('')}</ul>` : '<p class="lote-inst-desc lote-relato-vazio">Nenhum contrato lido deste banco.</p>'}
        ${desc}</li>`;
    }

    function introHtml() {
      const ap = lote.apresentacao, r = lote.resumo, s = lote.sintese;
      const abertas = lote.acoes.filter((a) => a.situacao !== 'recusada');
      const insts = s ? s.instituicoes : abertas.map((a) => ({ banco: a.reu || a.titulo || `Caso #${a.id}`, acoes: [a.id], contratos: [], descontos: null }));
      const lista = (titulo, itens) => itens.length ? `<h3>${titulo}</h3><ul class="lote-faltas">${itens.map((t) => `<li>${e(t)}</li>`).join('')}</ul>` : '';
      return `<section class="lote-bloco lote-intro" aria-labelledby="lote-assunto">
          <p class="lote-sobre">Sobre o caso</p>
          <h2 id="lote-assunto">${e(ap.assunto)}</h2>
          <p class="lote-intro-linha">${abertas.length} ${abertas.length === 1 ? 'ação' : 'ações'}, uma peça por banco${lote.etapa ? ` · etapa: <b>${e(ETAPA[lote.etapa] || lote.etapa)}</b>` : ''} · ${r.prontas} ${plural(r.prontas, 'pronta(s)', { semNumero: true })} · ${r.protocoladas} ${plural(r.protocoladas, 'protocolada(s)', { semNumero: true })}</p>
          ${s ? maisTexto(s.paragrafo, 'lote-relato') : ''}
          ${s && s.relatoCliente ? `<div class="lote-relato-cliente"><span>Relato do cliente no atendimento</span>${maisTexto(s.relatoCliente, 'lote-relato')}</div>` : ''}
          <div class="lote-proximo lote-${PROXIMO[ap.proximo.tipo]}${ap.proximo.tipo === 'trava' ? ' lote-trava" role="alert"' : '"'}><b>${ap.proximo.tipo === 'trava' ? 'Travado' : 'Próximo passo'}</b><span>${e(ap.proximo.texto)}</span></div>
          ${s && s.alertas.length ? `<ul class="lote-alertas">${s.alertas.map((t) => `<li>${e(t)}</li>`).join('')}</ul>` : ''}
          <div class="lote-intro-grade">
            <div><h3>Instituições e contratos${s && s.base === 'lida' ? ' <small>(extrato de empréstimos do INSS)</small>' : ''}</h3>
              <ol class="lote-bancos-lista">${insts.map((i, n) => instituicaoHtml(i, n + 1)).join('')}</ol>
              ${s && s.foraDasPecas ? `<p class="lote-sub">${s.foraDasPecas} ${plural(s.foraDasPecas, 'contrato(s) lido(s)', { semNumero: true })} que a Dra. tirou das peças.</p>` : ''}</div>
            <div>
              ${s ? lista('Pontos de fato (o que as fontes dizem)', s.pontos) : ''}
              ${s ? lista('O que o cliente pede', s.pedidos) : ''}
              <h3>Documentos comuns</h3>${faltasHtml()}${conferenciaHtml()}
            </div>
          </div>
          ${s && s.fatos.length ? `<details class="lote-conf"><summary>Linha do tempo <small>${s.fatos.length} ${plural(s.fatos.length, 'fato(s) lido(s)', { semNumero: true })} nos documentos</small></summary>
            <ol class="lote-tempo">${s.fatos.map((f) => `<li><b>${e(f.data || 'sem data')}</b> ${e(f.texto)}</li>`).join('')}</ol></details>` : ''}
          ${s && s.lacunas.length ? `<details class="lote-conf"><summary>O que falta apurar <small>${s.lacunas.length} ${plural(s.lacunas.length, 'ponto(s)', { semNumero: true })} sem fonte</small></summary>
            <ul class="lote-faltas">${s.lacunas.map((t) => `<li>${e(t)}</li>`).join('')}</ul></details>` : ''}
        </section>`;
    }

    function acaoHtml(a, i) {
      const protocolada = a.situacao === 'protocolada';
      const peca = a.peca ? `Peça v${a.peca.versao}${a.peca.final ? ' · <b>versão final</b>' : ''}` : 'Sem peça';
      const anexos = a.kit.length ? `${a.kit.length} ${plural(a.kit.length, 'anexo(s)', { semNumero: true })}` : 'nenhum anexo';
      const unidos = (a.unidos || []).map((u) => `<li>#${u.id} — ${e(u.titulo || 'sem título')}${protocolada ? '' : ` <button type="button" class="lote-link" data-separar="${u.id}">Separar</button>`}</li>`).join('');
      return `<article class="lote-acao" data-id="${a.id}">
        <div class="lote-acao-lado"><div class="lote-acao-n">${i + 1}</div>
          ${protocolada ? '' : `<input type="checkbox" class="lote-marcar" data-juntar="${a.id}" aria-label="Marcar ${e(a.reu || a.titulo || `a ação #${a.id}`)} para juntar em uma inicial">`}</div>
        <div class="lote-acao-corpo">
          <h3>${e(a.reu || a.titulo || `Caso #${a.id}`)}</h3>
          <p>${e(a.nomeFamilia || 'Tese não identificada')} · ${e(ETAPA[a.production_stage] || a.production_stage || '')}${a.case_number ? ` · nº <b>${e(a.case_number)}</b>` : ''}</p>
          <p class="lote-acao-meta">${chip(a.situacao)} <span>${peca}</span> <span>${anexos}${a.planilha ? ' + planilha' : ''}</span></p>
          ${unidos ? `<div class="lote-unidos"><small>Na mesma inicial:</small><ul>${unidos}</ul></div>` : ''}
          <details class="lote-kit"><summary>Ver o kit de protocolo</summary>
            <ol>${a.kit.map((k) => `<li>${e(k.nome)}${!k.temArquivo ? ' <small class="lote-aviso">sem arquivo no CRM: juntar à parte</small>' : ''}<small>chegou como ${e(k.original)}</small></li>`).join('') || '<li>Nenhum anexo ainda.</li>'}</ol>
          </details>
        </div>
        <div class="lote-acao-botoes">
          <button type="button" class="btn-sm" data-acao="abrir">Abrir a mesa</button>
          ${a.peca && !a.peca.final && !protocolada ? `<button type="button" class="btn-sm" data-acao="final">Marcar a v${a.peca.versao} como final</button>` : ''}
          ${protocolada ? '' : '<button type="button" class="btn-sm" data-acao="colar" title="Cole a peça revisada: o CRM põe no papel timbrado, na formatação das peças">Colar a peça revisada (versão final)</button>'}
          ${a.peca ? '<button type="button" class="btn-sm" data-acao="peca">Baixar a peça (timbrado)</button>' : ''}
          <button type="button" class="btn-sm" data-acao="kit">Baixar o kit (.zip)</button>
          ${protocolada ? '' : `<button type="button" class="btn-primary btn-sm" data-acao="protocolar"${a.situacao === 'pronta' ? '' : ' title="A peça ainda não está marcada como versão final"'}>Protocolar</button>`}
        </div>
      </article>`;
    }

    // Documentos agrupados por tipo (o mesmo tipo com vários arquivos fica recolhido). Repetidos já saíram no servidor.
    function docsHtml() {
      const visiveis = lote.documentos.filter((d) => d.escopo !== 'interno');
      const reu = (id) => { const a = lote.acoes.find((x) => x.id === id); return a ? (a.reu || `#${id}`) : `#${id}`; };
      const linha = (d) => `<li><span>${e(d.padrao || d.original)}</span>${d.padrao && d.padrao !== d.original ? `<small>chegou como ${e(d.original)}</small>` : ''}
        ${d.escopo === 'acao' ? `<small class="lote-bancos">${d.acoes.length ? d.acoes.map(reu).map(e).join(', ') : '<b>sem ação: anexe no card do banco certo</b>'}</small>` : ''}</li>`;
      const porTipo = (lista) => {
        const grupos = new Map();
        for (const d of lista) grupos.set(d.rotulo, [...(grupos.get(d.rotulo) || []), d]);
        if (!grupos.size) return '<p class="lote-sub">Nenhum.</p>';
        return [...grupos.entries()].map(([rotulo, ds]) => ds.length === 1
          ? `<ul class="lote-docs">${linha(ds[0])}</ul>`
          : `<details class="lote-grupo"><summary><span>${e(rotulo)}</span> <small>${ds.length} arquivos</small></summary><ul class="lote-docs">${ds.map(linha).join('')}</ul></details>`).join('');
      };
      const comuns = visiveis.filter((d) => d.escopo === 'comum'), deAcao = visiveis.filter((d) => d.escopo === 'acao');
      const aPadronizar = visiveis.filter((d) => d.padrao && d.padrao !== d.original).length;
      return `<div class="lote-docs-cab"><span>${visiveis.length} ${plural(visiveis.length, 'documento(s)', { semNumero: true })}, cada um uma vez${lote.repetidos ? ` · <b>${lote.repetidos}</b> ${plural(lote.repetidos, 'repetido(s)', { semNumero: true })} fora da lista e do kit` : ''}</span>
          ${aPadronizar ? `<button type="button" class="btn-sm" data-acao="padronizar">Dar o nome padrão a ${aPadronizar} ${plural(aPadronizar, 'documento(s)', { semNumero: true })}</button>` : ''}</div>
        ${lote.repetidos ? '<p class="lote-sub">Repetido é o mesmo arquivo em mais de uma ação, ou uma cópia com outro nome. Não é apagado: só não aparece, não vai no kit e não é lido de novo.</p>' : ''}
        <h4>Comuns a todas as ações</h4>${porTipo(comuns)}
        <h4>De um banco</h4>${porTipo(deAcao)}
        <label class="lote-enviar">Enviar documento do cliente (vale para todas as ações)
          <input type="file" multiple data-acao="enviar" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"></label>
        <label class="lote-enviar">Enviar uma pasta inteira (com as subpastas; vale para todas as ações)
          <input type="file" webkitdirectory multiple data-acao="pasta"></label>
        <p class="lote-sub lote-progresso" role="status" aria-live="polite"></p>`;
    }

    function render() {
      const r = lote.resumo;
      ov.innerHTML = `
        <header class="mesa-topo">
          <button type="button" class="mesa-voltar" data-acao="fechar">← Voltar ao quadro</button>
          <div class="mesa-quem"><h1>${e(lote.cliente)}</h1>
            <p>Card do cliente · ${r.total} ${r.total === 1 ? 'ação' : 'ações'}${r.travadas ? ` · <b>${r.travadas} ${plural(r.travadas, 'travada(s)', { semNumero: true })}</b>` : ''}</p></div>
        </header>
        <main class="lote-corpo">
          ${introHtml()}
          <section class="lote-bloco"><h2>Ações para protocolar, uma a uma</h2>
            <p class="lote-sub">Revise a peça na mesa, marque a versão final, baixe o kit e protocole. Para fazer uma inicial só, marque as ações do mesmo banco (empréstimo e cartão, por exemplo) e clique em "Juntar em uma inicial".</p>
            <div class="lote-acoes">${lote.acoes.map(acaoHtml).join('')}</div>
            <div class="lote-juntar" role="status" aria-live="polite" hidden><span></span>
              <button type="button" class="btn-primary btn-sm" data-acao="juntar">Juntar em uma inicial</button></div></section>
          <section class="lote-bloco"><h2>Documentos do cliente</h2>${docsHtml()}</section>
        </main>`;
      q('[data-acao="fechar"]').onclick = fechar;
      ov.querySelectorAll('.lote-acao').forEach((card) => {
        const id = Number(card.dataset.id);
        const a = lote.acoes.find((x) => x.id === id);
        card.querySelector('[data-acao="abrir"]').onclick = () => mesaDoCaso(id, async () => { mudou = true; await recarregar(); });
        card.querySelector('[data-acao="kit"]').onclick = async (ev) => {
          const b = ev.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = 'Montando o kit…';
          try { await baixar(`/api/lote/${clientId}/acao/${id}/kit`, 'kit.zip'); toast('Kit baixado: peça em Word, anexos renomeados e LEIA-ME'); } catch (err) { toast(err.message, 'error'); }
          b.disabled = false; b.textContent = t;
        };
        const fin = card.querySelector('[data-acao="final"]');
        if (fin) fin.onclick = async () => {
          fin.disabled = true;
          try { await api(`/api/mesa/documento/${a.peca.docId}/final`, { method: 'POST', body: JSON.stringify({ final: true }) }); toast(`v${a.peca.versao} marcada como versão final`); mudou = true; await recarregar(); }
          catch (err) { toast(err.message, 'error'); fin.disabled = false; }
        };
        const colar = card.querySelector('[data-acao="colar"]');
        if (colar) colar.onclick = () => abrirColar({ ...a, clienteId: clientId }, async () => { mudou = true; await recarregar(); });
        const baixarPeca = card.querySelector('[data-acao="peca"]');
        if (baixarPeca) baixarPeca.onclick = async () => {
          baixarPeca.disabled = true;
          try { await baixar(`/api/lote/${clientId}/acao/${id}/peca`, 'peca.docx'); } catch (err) { toast(err.message, 'error'); }
          baixarPeca.disabled = false;
        };
        const prot = card.querySelector('[data-acao="protocolar"]');
        if (prot) prot.onclick = async () => {
          if (a.situacao !== 'pronta' && !(await uiConfirm(`A peça de ${a.reu || 'esta ação'} ainda não está marcada como versão final. Protocolar mesmo assim?`))) return;
          const num = await uiPrompt(`Número do processo de ${a.reu || 'esta ação'}:`);
          if (!num || !num.trim()) return;
          try {
            await api(`/api/cases/${id}/production-stage`, { method: 'PATCH', body: JSON.stringify({ stage: 'protocolado', case_number: num.trim() }) });
            toast('Protocolada · próxima ação'); mudou = true; await recarregar();
          } catch (err) { toast(err.message, 'error'); }
        };
      });
      // Juntar: a Dra. marca ações do mesmo banco e elas viram UMA inicial (bancos diferentes, o servidor recusa).
      const barra = q('.lote-juntar'), marcas = [...ov.querySelectorAll('[data-juntar]')];
      const marcadas = () => marcas.filter((m) => m.checked).map((m) => lote.acoes.find((x) => x.id === Number(m.dataset.juntar))).filter(Boolean);
      const atualizarBarra = () => {
        const n = marcadas().length;
        barra.hidden = n === 0;
        barra.querySelector('span').textContent = n < 2 ? 'Marque mais uma ação do mesmo banco para juntar.' : `${n} ações marcadas`;
        barra.querySelector('button').disabled = n < 2;
      };
      marcas.forEach((m) => { m.onchange = atualizarBarra; });
      barra.querySelector('button').onclick = async (ev) => {
        const sel = marcadas();
        if (sel.length < 2) return;
        const lista = sel.map((a) => `• ${a.reu || a.titulo || `#${a.id}`} — ${a.nomeFamilia || 'tese não identificada'}`).join('\n');
        if (!(await uiConfirm(`Juntar em uma inicial só?\n\n${lista}\n\nUma peça, um kit e um protocolo. Só ações contra o mesmo banco. Dá para separar depois.`))) return;
        const b = ev.currentTarget; b.disabled = true;
        try {
          const r2 = await api('/api/mesa/juntar', { method: 'POST', body: JSON.stringify({ casos: sel.map((a) => a.id) }) });
          toast(`Juntadas na ação #${r2.principal}. Gere a peça de novo na mesa para ela trazer todos os pedidos.`);
          mudou = true; await recarregar();
        } catch (err) { toast(err.message, 'error'); b.disabled = false; }
      };
      ov.querySelectorAll('[data-separar]').forEach((b) => b.onclick = async () => {
        if (!(await uiConfirm(`Separar o pedido #${b.dataset.separar}? Ele volta a ser uma ação com peça própria.`))) return;
        b.disabled = true;
        try { await api(`/api/mesa/${b.dataset.separar}/separar`, { method: 'POST', body: '{}' }); toast('Pedido separado: volta a ser uma ação própria'); mudou = true; await recarregar(); }
        catch (err) { toast(err.message, 'error'); b.disabled = false; }
      });
      const pad = q('[data-acao="padronizar"]');
      if (pad) pad.onclick = async () => {
        pad.disabled = true;
        try { const r2 = await api(`/api/lote/${clientId}/padronizar`, { method: 'POST', body: '{}' }); toast(`${r2.renomeados} ${plural(r2.renomeados, 'documento(s)', { semNumero: true })} com o nome padrão. O nome de chegada fica guardado.`); mudou = true; await recarregar(); } catch (err) { toast(err.message, 'error'); pad.disabled = false; }
      };
      // Sobe um a um para o cliente (sem ação: vale para todas). Devolve quantos subiram.
      const progresso = q('.lote-progresso');
      async function enviarArquivos(arquivos) {
        let ok = 0;
        for (const [i, f] of arquivos.entries()) {
          if (progresso) progresso.textContent = `Enviando ${i + 1} de ${arquivos.length}: ${f.name}`;
          const base64 = await new Promise((res, erro) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = erro; r.readAsDataURL(f); });
          try { await api('/api/documents', { method: 'POST', body: JSON.stringify({ client_id: clientId, name: f.name, type: 'anexo', folder: 'processos', status: 'recebido', file_base64: base64, mime: f.type || 'application/octet-stream' }) }); ok++; }
          catch (err) { toast(`${f.name}: ${err.message}`, 'error'); }
        }
        return ok;
      }
      const env = q('[data-acao="enviar"]');
      if (env) env.onchange = async () => {
        const arquivos = [...env.files].filter((f) => f.size <= 15 * 1024 * 1024 || (toast(`${f.name}: maior que 15 MB`, 'error'), false));
        env.disabled = true;
        const ok = await enviarArquivos(arquivos);
        toast(`${ok} ${plural(ok, 'arquivo(s) enviado(s)', { semNumero: true })}`); mudou = true; await recarregar();
      };
      const pasta = q('[data-acao="pasta"]');
      if (pasta) pasta.onchange = async () => {
        const { enviar, ignorados } = arquivosDaPasta([...pasta.files]);
        if (!enviar.length) { toast('Nenhum documento aceito nessa pasta (PDF, imagem ou Word, até 15 MB)', 'error'); pasta.value = ''; return; }
        const aviso = ignorados.length ? `\n\nFicam de fora ${ignorados.length}:\n${ignorados.slice(0, 8).map((x) => `• ${x.nome} (${x.motivo})`).join('\n')}${ignorados.length > 8 ? '\n…' : ''}` : '';
        if (!(await uiConfirm(`Enviar ${enviar.length} ${plural(enviar.length, 'documento(s)', { semNumero: true })} desta pasta para o cliente? Valem para todas as ações.${aviso}`))) { pasta.value = ''; return; }
        pasta.disabled = true;
        const ok = await enviarArquivos(enviar);
        toast(`${ok} de ${enviar.length} ${plural(enviar.length, 'documento(s) da pasta enviado(s)', { semNumero: true })}`); mudou = true; await recarregar();
      };
    }

    async function recarregar() { try { await carregar(); render(); } catch (err) { toast(err.message, 'error'); } }

    try { await carregar(); } catch (err) {
      document.removeEventListener('keydown', onKey, true); ov.remove(); document.body.classList.remove('lote-aberto');
      toast(err.message || 'Não foi possível abrir o cliente', 'error'); return;
    }
    render();
    q('[data-acao="fechar"]')?.focus();
  };
})();
