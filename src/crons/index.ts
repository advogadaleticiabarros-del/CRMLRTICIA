import cron from 'node-cron';
import { db } from '../config/database';
import { deadlineCounterService } from '../services/DeadlineCounterService';
import { notificationService } from '../services/NotificationService';
import { calendarSyncService } from '../services/CalendarSyncService';
import { telegramNotificationService } from '../services/TelegramNotificationService';
import { runMonitoringJob, runDiscoveryJob } from '../services/monitoringService';
import { sendMorningBriefings, sendMorningBriefingWhatsapp } from '../services/morningBriefingService';
import { runPropostaFollowups, runFechamentoDefinitivoPropostas } from '../services/propostaFollowupService';
import { captureDailyMetrics } from '../services/metricsSnapshotService';
import { runJob } from './runner';
import { nivelUrgencia } from '../utils/urgenciaPrazo';
import { plural } from '../utils/plural';

/**
 * Rotinas automáticas do CRM.
 *
 * Todas passam pelo `runJob`: a falha NÃO derruba o servidor (comportamento
 * mantido), mas agora aparece no log, fica registrada em `job_runs` e avisa os
 * admins no sino. Antes usávamos `catch {}` — o erro sumia em silêncio.
 *
 * `critica: true` = prazos, backup e financeiro (falha aqui gera dano real).
 */
export function startCronJobs() {
  // ── WhatsApp: religa o auto-envio no boot se a instância já estiver conectada
  // (a sessão em si mora no servidor da Uazapi, não precisa "reconectar" aqui).
  setTimeout(() => {
    runJob('whatsapp:reconectar', async () => {
      const m = await import('../services/uazapiInstance');
      await m.startIfSession();
    });
  }, 8000);

  // ── Leitor de sentença: no boot e às 7h50, lê as sentenças/acórdãos dos
  // últimos 15 dias ainda não lidos (as já lidas são puladas sem gastar IA).
  // Cobre as decisões que chegaram antes do Leitor existir e qualquer uma
  // cuja leitura falhou na hora (IA fora do ar).
  setTimeout(() => {
    runJob('leitor:decisoes-recentes', async () => {
      const { lerDecisoesRecentes } = await import('../services/monitoringService');
      return lerDecisoesRecentes();
    });
  }, 60000);
  cron.schedule('50 7 * * *', () => {
    runJob('leitor:decisoes-recentes', async () => {
      const { lerDecisoesRecentes } = await import('../services/monitoringService');
      return lerDecisoesRecentes();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Cérebro: a cada 10 min calcula o vetor de significado dos trechos do
  // cofre Obsidian que chegaram e ainda não têm (busca por sentido).
  cron.schedule('*/10 * * * *', () => {
    runJob('cerebro:indexar', async () => {
      const { indexarPendentes } = await import('../services/cerebroServico');
      return indexarPendentes(200);
    }, { silencioso: true });
  });

  // ── Ponte do Obsidian: de hora em hora confere o sinal de vida do programa do
  // computador do escritório; 24 h sem sinal vira erro do sistema (Dr. Bento avisa).
  cron.schedule('35 * * * *', () => {
    runJob('obsidian:ponte-vigia', async () => (await import('../services/obsidianPonteServico')).vigiarPonte(), { silencioso: true });
  });

  // ── Pesquisa de Leis: acervo público (github.com/ctresb/leis) num processo
  // separado. No boot, baixa e indexa se ainda não existe (1ª vez); todo
  // domingo às 5h15, traz o que mudou na semana e reindexa só isso.
  setTimeout(async () => {
    const { estadoAcervo, dispararAtualizacao } = await import('../services/leisServico');
    const e = estadoAcervo();
    if (!e.pronto && !e.atualizando) runJob('leis:atualizar', () => dispararAtualizacao());
  }, 3 * 60 * 1000);
  cron.schedule('15 5 * * 0', () => {
    runJob('leis:atualizar', async () => (await import('../services/leisServico')).dispararAtualizacao());
  }, { timezone: 'America/Sao_Paulo' });

  // ── Esteira comercial (escritório virtual), de hora em hora em horário
  // comercial. Cada passo tem trava em esteira_avisos: nada sai duas vezes.
  //  • Produtor de proposta: monta a proposta e pede aprovação à Dra.
  //  • Fechador de contrato: revisão pendente e lembretes de assinatura.
  //  • Coletor de documentos: pede, confere, cobra e escreve o relato.
  cron.schedule('5 8-19 * * *', () => {
    runJob('comercial:produtor-proposta', async () => (await import('../services/esteiraComercialServico')).produzirPropostas(3));
  }, { timezone: 'America/Sao_Paulo' });
  cron.schedule('20 8-19 * * *', () => {
    runJob('comercial:fechador-contrato', async () => (await import('../services/esteiraComercialServico')).acompanharContratos());
  }, { timezone: 'America/Sao_Paulo' });
  cron.schedule('35 8-19 * * *', () => {
    runJob('comercial:coletor-documentos', async () => (await import('../services/esteiraComercialServico')).coletarDocumentos());
  }, { timezone: 'America/Sao_Paulo' });
  // Ficha automática (Dra. Camila): de meia em meia hora, lê o que leads e clientes
  // mandaram (texto, foto, PDF) e completa a ficha. Também completa as fichas antigas.
  cron.schedule('10,40 7-21 * * *', () => {
    runJob('ficha:completar', async () => (await import('../services/fichaServico')).varrerFichas());
  }, { timezone: 'America/Sao_Paulo' });

  // Dra. Helena: documento novo depois da análise → confere de novo contra a história.
  cron.schedule('50 8-19 * * *', () => {
    runJob('analista:documentos-novos', async () => (await import('../services/analistaServico')).reanalisarComNovos());
  }, { timezone: 'America/Sao_Paulo' });

  // ── Dra. Lívia: estuda o tom de voz da equipe toda segunda às 7h30 (e 2 min
  // depois do boot, se ainda não houver guia). Sociedade dos agentes:
  // conversas a cada 10 min (a partir das ações reais) e reunião às 18h15.
  cron.schedule('30 7 * * 1', () => {
    runJob('atendente:tom-de-voz', async () => (await import('../services/atendenteServico')).estudarTomDeVoz());
  }, { timezone: 'America/Sao_Paulo' });
  setTimeout(async () => {
    const { guiaAtual, estudarTomDeVoz } = await import('../services/atendenteServico');
    if (!(await guiaAtual().catch(() => ({ guia: null }))).guia) runJob('atendente:tom-de-voz', () => estudarTomDeVoz());
  }, 120_000);
  cron.schedule('*/10 * * * *', () => {
    runJob('sociedade:conversas', async () => (await import('../services/sociedadeServico')).gerarConversas(), { silencioso: true });
  });
  cron.schedule('15 18 * * *', () => {
    runJob('sociedade:reuniao', async () => (await import('../services/sociedadeServico')).reuniaoDiaria());
  }, { timezone: 'America/Sao_Paulo' });

  // ── a cada 20 min: verifica se a conexão do WhatsApp caiu ── CRÍTICO ──────
  // Antes só existia o religamento único no boot acima — se a sessão caísse
  // no meio do dia (ex.: WhatsApp deslogado por "outro aparelho", como já
  // aconteceu), ninguém percebia até alguém abrir o Painel de Saúde ou tentar
  // enviar algo. Esta checagem NÃO reconecta sozinha (quando a sessão é
  // invalidada do lado do WhatsApp, só escanear o QR de novo resolve) — só
  // avisa rápido no sino em vez de depender de alguém notar.
  cron.schedule('*/20 * * * *', () => {
    runJob('whatsapp:verificar-conexao', async () => {
      const { getStatus } = await import('../services/uazapiInstance');
      const st = await getStatus();
      if (!st.connected && !st.connecting) {
        throw new Error(st.lastError || 'Instância do WhatsApp desconectada — reconecte em Configurações → Conexão do WhatsApp.');
      }
      return { connected: true };
    }, { critica: true, silencioso: true });
  });

  // ── 06:00: monitoramento adiantado — garante movimentação fresca ANTES do
  // briefing das 07h. O monitoramento de hora em hora (linha ~285) cobre o
  // resto do dia; este é só pra não esperar até 07h pra ter a 1ª rodada.
  cron.schedule('0 6 * * *', () => {
    runJob('monitoramento:processos-pre-briefing', () => runMonitoringJob(), { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Resumo matinal por e-mail às 07:00 (horário de Brasília) ──────────────
  // janelaIdempotenciaMin: pula se já mandou com sucesso nos últimos 10 min —
  // protege contra e-mail duplicado se 2 processos do servidor rodarem juntos
  // por um instante (ex.: durante deploy). Ver comentário em crons/runner.ts.
  cron.schedule('0 7 * * *', () => {
    runJob('briefing:matinal', () => sendMorningBriefings(), { janelaIdempotenciaMin: 10 });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Mesmo resumo matinal, organizado por seções, no WhatsApp às 08:00 ─────
  cron.schedule('0 8 * * *', () => {
    runJob('briefing:matinal-whatsapp', () => sendMorningBriefingWhatsapp());
  }, { timezone: 'America/Sao_Paulo' });

  // ── Jornal Jurídico (STJ/STF/CNJ, filtrado por IA) — mesmo horário do
  // resumo matinal, mas em e-mail separado (substitui o antigo "Radar
  // Jurídico" que ficava sempre vazio dentro do resumo principal).
  cron.schedule('0 7 * * *', () => {
    runJob('briefing:jornal-juridico', async () => {
      const { sendLegalNewsDigest } = await import('../services/legalNewsService');
      return await sendLegalNewsDigest();
    }, { janelaIdempotenciaMin: 10 });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Fechamento do dia às 18:30 (Brasília) ──────────────────────────────────
  cron.schedule('30 18 * * *', () => {
    runJob('briefing:fechamento-dia', async () => {
      const { sendEveningClosing } = await import('../services/eveningClosingService');
      return await sendEveningClosing();
    }, { janelaIdempotenciaMin: 10 });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Follow-up automático de propostas enviadas (48h / 5 dias / 7 dias) ────
  cron.schedule('0 10 * * *', () => {
    runJob('propostas:followup', () => runPropostaFollowups());
  }, { timezone: 'America/Sao_Paulo' });

  // ── Fechamento definitivo da 2ª janela: proposta que já usou a extensão
  // única de prazo (botão "Preciso de mais tempo" na expiração de 7 dias) e
  // sumiu de novo por mais 7 dias — fecha como 'expirada' (não 'recusada',
  // ela nunca disse não) e manda a mesma mensagem calorosa de fechamento,
  // sem oferecer 3ª chance. Silencioso do lado da Letícia.
  cron.schedule('30 10 * * *', () => {
    runJob('propostas:fechamento-definitivo', () => runFechamentoDefinitivoPropostas(), { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Dia 1º às 08:00: manda o relatório executivo do mês que fechou por e-mail
  cron.schedule('0 8 1 * *', () => {
    runJob('relatorio:mensal-envio', async () => {
      const { sendMonthlyExecutiveReportEmail } = await import('../services/monthlyExecutiveReportEmail');
      const r = await sendMonthlyExecutiveReportEmail();
      if (!r.ok && !r.skipped) throw new Error(r.error || 'Falha ao enviar o relatório executivo');
      return { mes: r.month, enviado: r.ok };
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── Retrato diário das métricas (sparklines) às 23:00 (Brasília) ──────────
  cron.schedule('0 23 * * *', () => {
    runJob('metricas:retrato-diario', () => captureDailyMetrics());
  }, { timezone: 'America/Sao_Paulo' });
  // Garante o ponto de hoje logo após subir o servidor (não espera até 23h)
  setTimeout(() => { runJob('metricas:retrato-boot', () => captureDailyMetrics(), { silencioso: true }); }, 12000);

  // ── a cada 5 min: atualiza contadores de prazos ── CRÍTICO ────────────────
  cron.schedule('*/5 * * * *', () => {
    runJob('prazos:contadores', () => deadlineCounterService.updateAllCounters(),
      { critica: true, silencioso: true });
  });

  // ── a cada 5 min: despacha notificações pendentes ── CRÍTICO ──────────────
  cron.schedule('*/5 * * * *', () => {
    runJob('notificacoes:despachar', async () => {
      const pending = await notificationService.getPending();
      for (const n of pending) await notificationService.dispatch(n);
      return { despachadas: pending.length };
    }, { critica: true, silencioso: true });
  });

  // ── a cada hora: gera alertas de prazos próximos ── CRÍTICO ───────────────
  cron.schedule('0 * * * *', () => {
    runJob('prazos:alertas', () => generateDeadlineAlerts(), { critica: true });
  });

  // ── a cada 15 min: avisa (uma vez) quando um prazo pendente vence ── CRÍTICO
  cron.schedule('*/15 * * * *', () => {
    runJob('prazos:vencidos', () => alertOverdueDeadlines(), { critica: true, silencioso: true });
  });

  // ── a cada 15 min: alerta reuniões e audiências próximas ── CRÍTICO ───────
  cron.schedule('*/15 * * * *', () => {
    runJob('agenda:eventos-proximos', () => alertUpcomingEvents(),
      { critica: true, silencioso: true });
  });

  // ── 07:30: vigia da carteira — processo parado e prescrição se aproximando ─
  cron.schedule('30 7 * * *', () => {
    runJob('carteira:vigia', async () => {
      const m = await import('../services/carteiraVigiaJob');
      const r = await m.runVigiaCarteira();
      return { 'avisos de processo parado': r.parados, 'avisos de prescrição': r.prescricao };
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── 06:45: raio-x da carteira (Dr. Vítor) — antes do briefing das 7h. Confere
  // cada processo e caso ativo, repassa cada pendência ao colega certo (vira
  // conversa no mural) e avisa a Dra. só quando surge algo grave ou às segundas.
  cron.schedule('45 6 * * *', () => {
    runJob('carteira:raio-x', async () => {
      const m = await import('../services/carteiraRaioXJob');
      return m.runRaioXCarteira();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── 8h: acordos que vencem hoje, amanhã e em 2 dias (e os vencidos sem baixa) ──
  cron.schedule('0 8 * * *', () => {
    runJob('acordos:aviso-vencimento', async () => {
      const m = await import('../services/assistenteWhatsappMysql');
      return m.avisarAcordosAVencer();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── a cada minuto: lembretes pedidos ao assistente do WhatsApp ("me lembra às 9h…") ──
  cron.schedule('* * * * *', () => {
    runJob('assistente:lembretes', async () => {
      const m = await import('../services/assistenteWhatsappMysql');
      return m.enviarLembretesAssistente();
    }, { silencioso: true });
  });

  // ── a cada 5 min: lembrete pessoal/recado/medicamento por WhatsApp ────────
  cron.schedule('*/5 * * * *', () => {
    runJob('agenda:lembretes-pessoais', async () => {
      const m = await import('../services/agendaPessoalJobs');
      return m.enviarLembretesPessoais();
    }, { silencioso: true });
  });

  // ── 00:20 e 12:20: gera a ocorrência de hoje/amanhã das séries diárias ─────
  cron.schedule('20 0,12 * * *', () => {
    runJob('agenda:repeticao-diaria', async () => {
      const m = await import('../services/agendaPessoalJobs');
      return m.gerarOcorrenciasDiarias();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── a cada 10 min: sincroniza Google Calendar ─────────────────────────────
  cron.schedule('*/10 * * * *', () => {
    runJob('agenda:sync-incremental', async () => {
      const [users] = await db.query(
        'SELECT DISTINCT user_id FROM google_accounts WHERE sync_enabled = 1'
      ) as any;
      const falhas: string[] = [];
      for (const u of users) {
        // Isola cada usuário: falha em um não impede a sync dos demais — mas registra.
        try {
          const r = await calendarSyncService.fullSync(u.user_id);
          // fullSync não lança em falha de autenticação (isolada por conta) — sem
          // isso, o cron reportava "ok" com a sincronização de fato quebrada.
          if (r.fromGoogle.errors) falhas.push(`user ${u.user_id} (google→crm): ${r.fromGoogle.lastError || 'erro desconhecido'}`);
        }
        catch (e: any) { falhas.push(`user ${u.user_id}: ${e?.message || e}`); }
      }
      if (falhas.length) throw new Error(`${falhas.length} ${plural(falhas.length, 'conta(s)', { semNumero: true })} falharam · ${falhas.join(' | ')}`);
      return { contas: users.length };
    }, { silencioso: true });
  });

  // ── a cada 10 min: busca e-mails novos do parceiro (Infinity) no Gmail ────
  cron.schedule('*/10 * * * *', () => {
    runJob('parceria:sync-gmail', async () => {
      const { syncInboxNow } = await import('../services/partnerInboxService');
      return await syncInboxNow(null);
    }, { silencioso: true });
  });

  // ── sincronização completa diária às 06:00 (Brasília) ─────────────────────
  cron.schedule('0 6 * * *', () => {
    runJob('agenda:sync-completa', async () => {
      const [users] = await db.query(
        'SELECT DISTINCT user_id FROM google_accounts WHERE sync_enabled = 1'
      ) as any;
      let fromG = 0, toG = 0;
      const falhas: string[] = [];
      for (const u of users) {
        const r = await calendarSyncService.fullSync(u.user_id);
        fromG += r.fromGoogle.created + r.fromGoogle.updated;
        toG   += r.toGoogle.created + r.toGoogle.updated;
        // Antes os erros eram ignorados: o Google recusava a conexão
        // (invalid_grant) e a rotina seguia "ok" — agenda congelada desde 30/06/2026.
        if (r.fromGoogle.errors && r.fromGoogle.lastError) falhas.push(`usuário ${u.user_id}: ${r.fromGoogle.lastError}`);
      }
      if (falhas.length && !fromG) {
        throw new Error(`Google Agenda não sincroniza — reconecte a conta Google em Configurações (${falhas.join('; ').slice(0, 300)})`);
      }
      return { contas: users.length, googleParaCrm: fromG, crmParaGoogle: toG };
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── diário 7h: prazos e cobranças vencidas ── CRÍTICO ─────────────────────
  cron.schedule('0 7 * * *', () => {
    runJob('financeiro:vencidos', () => alertOverdueItems(), { critica: true });
  });

  // ── diário 06:50: recalcula a fila de cobrança (Inadimplência) ────────────
  // Antes só atualizava quando alguém clicava "Recalcular agora" na tela —
  // podia ficar dias parada sem ninguém notar (achado da auditoria do
  // Dashboard, 22/09/2026). Roda antes do "financeiro:vencidos" das 7h pra
  // esse já sair com a fila fresca.
  cron.schedule('50 6 * * *', () => {
    runJob('financeiro:inadimplencia-recalcular', async () => {
      const { recalcularInadimplencias } = await import('../routes/inadimplencias');
      return await recalcularInadimplencias();
    }, { critica: true });
  });

  // ── diário 08:00 (nova tentativa 12:00): vencimentos no WhatsApp do ESCRITÓRIO ── CRÍTICO
  // A régua automática de cobrança AO CLIENTE (e-mail D-3/D0/D+3/D+7) foi
  // desligada em 17/11/2026: "Não envie cobranças automáticas [...] só pode
  // enviar para o cliente se eu autorizar". Agora a equipe recebe o aviso com
  // multa e juros do dia, e a cobrança vira rascunho para aprovar.
  for (const quando of ['0 8 * * *', '0 12 * * *']) {
    cron.schedule(quando, () => {
      runJob('financeiro:vencimentos-escritorio', async () => {
        const { avisarVencimentosEscritorio } = await import('../services/vencimentosEscritorio');
        return await avisarVencimentosEscritorio();
      }, { critica: true });
    }, { timezone: 'America/Sao_Paulo' });
  }

  // ── dia 1º, 8h10: fecha CBS/IBS do mês anterior e avisa o escritório ─────
  // Reforma tributária (17/12/2026). Só a partir de fev/2027 (mês de jan/2027).
  cron.schedule('10 8 1 * *', () => {
    runJob('financeiro:impostos-mensal', async () => {
      const { avisarFechamentoFiscal } = await import('../services/fiscal/fiscalMysql');
      return await avisarFechamentoFiscal();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── dias 1º, 5 e 10, 8h20: fechamento financeiro do mês anterior ─────────
  // Pedido de 21/12/2026: lembrete para lançar o extrato bancário e as faturas
  // do cartão. Dia 1º cria a tarefa; 5 e 10 só insistem se ela seguir aberta.
  cron.schedule('20 8 1,5,10 * *', () => {
    runJob('financeiro:fechamento-mensal', async () => {
      const { lembrarFechamentoMensal } = await import('../services/fechamentoMensalFinanceiro');
      return await lembrarFechamentoMensal();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── diário 00:40: gera despesas/receitas RECORRENTES do dia ── CRÍTICO ────
  cron.schedule('40 0 * * *', () => {
    runJob('financeiro:recorrentes', async () => {
      const { generateRecurringRecords } = await import('../services/financeReminders');
      return await generateRecurringRecords();
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });
  // Também roda 30s após subir (não perde o ciclo se o deploy cair no horário)
  setTimeout(() => {
    runJob('financeiro:recorrentes-boot', async () => {
      const m = await import('../services/financeReminders');
      return await m.generateRecurringRecords();
    }, { critica: true, silencioso: true });
  }, 30000);

  // ── a cada 6h: pagamentos "Já paguei" parados há 48h+ sem confirmação ─────
  cron.schedule('0 */6 * * *', () => {
    runJob('financeiro:pagamentos-parados', async () => {
      const { alertStuckPayments } = await import('../services/financeReminders');
      return await alertStuckPayments();
    }, { critica: true });
  });

  // ── diário 07:15: prepara a fila de WhatsApp (cobrança/audiência) ─────────
  cron.schedule('15 7 * * *', () => {
    runJob('whatsapp:fila', async () => {
      const { generateWhatsappQueue } = await import('../services/whatsappQueue');
      return await generateWhatsappQueue();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── diário 09:00: conversas sem resposta do cliente há 7 dias ─────────────
  cron.schedule('0 9 * * *', () => {
    runJob('whatsapp:conversas-paradas', async () => {
      const { alertSilentChats } = await import('../services/whatsappQueue');
      return await alertSilentChats();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── segunda 08:00: resumo semanal por e-mail aos parceiros ────────────────
  cron.schedule('0 8 * * 1', () => {
    runJob('parceria:resumo-semanal', async () => {
      const { sendPartnerWeeklyDigests } = await import('../services/partnerWeeklyDigest');
      return await sendPartnerWeeklyDigests();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── diário 07:10: audiências de casos de PARCERIA a 7 e 3 dias ── CRÍTICO ─
  cron.schedule('10 7 * * *', () => {
    runJob('parceria:alerta-audiencias', async () => {
      const { sendPartnerHearingAlerts } = await import('../services/partnerHearingAlerts');
      return await sendPartnerHearingAlerts();
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── backup 3x/dia: 02h, 09h, 19h (dump comprimido → MEGA + disco local) ───
  // Reforçado em 07/10/2026 ("o backup não pode falhar nenhum dia"):
  //  - cada etapa tem tempo limite e o arquivo é conferido antes de salvar;
  //  - falhou/travou → tenta de novo sozinho (fazerBackup);
  //  - 45 min depois de cada horário, a vigia confere se a cópia existe e refaz;
  //  - 20h30, aviso diário "backup realizado" por WhatsApp + sino.
  // Um destino só (MEGA ou VPS) ainda protege os dados, mas gera aviso próprio.
  const executarBackup = () => {
    runJob('backup:diario', async () => {
      const { fazerBackup } = await import('../services/backupRotina');
      const r = await fazerBackup();
      if (!r.m || !r.l) {
        const falhou = !r.m ? 'MEGA' : 'disco local';
        await runJob('backup:diario:aviso-destino-parcial', async () => {
          throw new Error(`Backup rodando em UM destino só — ${falhou} falhou: ${r.erroMega || r.erroLocal}. O outro destino está protegendo os dados, mas isto precisa ser corrigido antes que também falhe.`);
        }, { critica: true });
      }
      return r;
    }, { critica: true });
  };
  cron.schedule('0 2 * * *', executarBackup, { timezone: 'America/Sao_Paulo' });
  cron.schedule('0 9 * * *', executarBackup, { timezone: 'America/Sao_Paulo' });
  cron.schedule('0 19 * * *', executarBackup, { timezone: 'America/Sao_Paulo' });

  // Vigia: 45 min depois de cada horário, confere se a cópia foi feita; se não, refaz e avisa.
  cron.schedule('45 2,9,19 * * *', () => {
    runJob('backup:recuperacao', async () => {
      const { vigiarBackupsPerdidos } = await import('../services/backupRotina');
      return await vigiarBackupsPerdidos();
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // Briefing da véspera da audiência trabalhista (07/10/2026): todo dia às 9h,
  // um briefing por audiência trabalhista de AMANHÃ, pelo WhatsApp do briefing.
  cron.schedule('0 9 * * *', () => {
    runJob('audiencia:briefing-vespera', async () => {
      const { enviarBriefingsDeAmanha } = await import('../services/briefingAudienciaJob');
      return await enviarBriefingsDeAmanha();
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // Audiências de publicações antigas (10/12/2026): todo dia às 6h50, as
  // movimentações já guardadas com audiência futura ainda fora da agenda.
  cron.schedule('50 6 * * *', () => {
    runJob('audiencia:varredura-antigas', async () => {
      const { varrerAudienciasPendentesNoBanco } = await import('../services/audienciaDetectada');
      return await varrerAudienciasPendentesNoBanco();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // Aviso diário "backup realizado" (WhatsApp + sino) — pedido 07/10/2026.
  cron.schedule('30 20 * * *', () => {
    runJob('backup:aviso-diario', async () => {
      const { enviarRelatorioDiario } = await import('../services/backupRotina');
      return await enviarRelatorioDiario();
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── toda semana (domingo 03h30): PROVA REAL do backup (restaura num banco
  // temporário). Era mensal; virou semanal em 07/10/2026 — backup que não
  // restaura não é backup, e um mês sem prova é tempo demais.
  // (A vigia do peso da mídia abaixo continua junto, agora semanal.)
  cron.schedule('30 3 * * 0', () => {
    runJob('backup:prova-de-restauracao', async () => {
      const { runRestoreCheckAndNotify } = await import('../services/restoreService');
      return await runRestoreCheckAndNotify();
    }, { critica: true });

    // Vigia do peso da mídia do WhatsApp no banco (entra no dump diário do MEGA)
    runJob('whatsapp:peso-midia', async () => {
      const [[m]] = await db.query(
        'SELECT COALESCE(SUM(LENGTH(data)),0) AS bytes, COUNT(*) AS n FROM whatsapp_media'
      ) as any;
      const mb = Math.round(Number(m.bytes) / 1048576);
      if (mb > 400) {
        const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
        for (const a of admins) {
          await db.query(
            `INSERT INTO notifications (user_id, title, message, notification_type, channel, scheduled_at, status)
             VALUES (?, ?, ?, 'midia_grande', 'sistema', NOW(), 'pendente')`,
            [a.id, 'Mídia do WhatsApp ocupando muito espaço',
             `Os arquivos recebidos pelo WhatsApp somam ${mb} MB no banco (${m.n} arquivos) e engordam o backup diário. Considere migrar os antigos para o Drive ou definir uma retenção.`]);
        }
      }
      return { arquivos: m.n, mb };
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── descoberta por OAB (DJEN/Comunica): antes rodava só 1x/dia às 06h.
  // Pesquisamos e NÃO existe limite de requisições oficialmente documentado
  // para essa API específica (comunicaapi.pje.jus.br — diferente da DataJud,
  // que documenta 120 req/min). Sem esse número, o caminho seguro é subir a
  // frequência aos poucos, não de uma vez: 06h → 07h/13h/19h (3x no horário
  // comercial) é um primeiro passo moderado, não agressivo. A proteção contra
  // bloqueio (backoff 429/403 em fetchDjenByOAB + circuit breaker + aviso aos
  // admins + stagger entre OABs em runDiscoveryJob, ver src/services/djen.ts
  // e src/services/monitoringService.ts) foi implementada ANTES de aumentar
  // a frequência, de propósito. Se rodar um tempo sem nenhum aviso de
  // "DJEN bloqueou" no sino, dá pra apertar mais (ex.: a cada 2h). Se
  // aparecer aviso de bloqueio, é sinal de recuar, não de insistir.
  cron.schedule('0 7,13,19 * * *', () => {
    runJob('monitoramento:descoberta-oab', () => runDiscoveryJob());
  }, { timezone: 'America/Sao_Paulo' });

  // ── busca no DJEN pelo NOME da advogada (10/12/2026): 10 min depois da
  // busca pela OAB, pega publicação com OAB errada ou sem OAB. Processo do
  // CRM recebe a publicação; fora do CRM vai para conferência (relatório).
  cron.schedule('10 7,13,19 * * *', () => {
    runJob('monitoramento:busca-por-nome', async () => {
      const { buscarPublicacoesPorNomeNoBanco } = await import('../services/buscaPorNomeJob');
      return await buscarPublicacoesPorNomeNoBanco();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── relatório diário de intimações (13/11/2026): depois da busca das 7h,
  // e-mail (PDF, planilha e recorte) + WhatsApp da equipe com o prazo e a data
  // limite de cada publicação nova. Dia útil sem publicação: só e-mail "nada encontrado".
  cron.schedule('25 7 * * *', () => {
    runJob('intimacoes:relatorio-diario', async () => {
      const { enviarRelatorioIntimacoes } = await import('../services/relatorioIntimacoesJob');
      return enviarRelatorioIntimacoes();
    }, { janelaIdempotenciaMin: 60 });
  }, { timezone: 'America/Sao_Paulo' });

  // ── AGENTE DE PRAZOS — Dra. Paula (18/11/2026): 7h40, 13h40 e 19h40, depois
  // das buscas no DJEN (7h, 13h, 19h) e do e-mail do tribunal. Lê as
  // intimações a confirmar, define o prazo (data pela regra; a IA só lê o
  // texto), confere se os prazos pendentes já foram cumpridos e avisa a Dra.
  // e a Jessica no WhatsApp quando há novidade. Ver agentePrazos.ts.
  cron.schedule('40 7,13,19 * * *', () => {
    runJob('prazos:agente', async () => {
      const { rodarAgentePrazosAgora } = await import('../services/agentePrazosMysql');
      return rodarAgentePrazosAgora();
    }, { critica: true, janelaIdempotenciaMin: 30 });
  }, { timezone: 'America/Sao_Paulo' });

  // Classificação dos processos (18/11/2026): justiça, instância, classe e
  // assuntos pelo DataJud, área (só se vazia) e temperatura pelas decisões
  // (quente, morno, frio). 2x/dia; DataJud até 30 processos por rodada. Ver classificacaoProcesso.ts.
  cron.schedule('20 5,14 * * *', () => {
    runJob('processos:classificar', async () => {
      const { classificarProcessos } = await import('../services/classificacaoProcessoMysql');
      return classificarProcessos();
    }, { janelaIdempotenciaMin: 60 });
  }, { timezone: 'America/Sao_Paulo' });

  // ── monitoramento processual (DataJud, por processo): de hora em hora, 07h–20h ── CRÍTICO
  // Antes rodava só 08h/16h (+ um extra às 06h, ver linha ~36) — publicação
  // judicial não costuma sair de madrugada, então concentra a frequência
  // maior no horário comercial em vez de rodar 24h contra a API pública.
  // (Fonte diferente do DJEN acima — DataJud documenta 120 req/min por chave,
  // mas na prática passou a devolver 429 com bem menos: desde 23/11/2026 cada
  // rodada consulta só um lote dos processos mais antigos, não sobrepõe a
  // anterior e para no primeiro limite. Ver runMonitoringJob e freioDataJud.ts.)
  cron.schedule('0 7-20 * * *', () => {
    runJob('monitoramento:processos', () => runMonitoringJob(), { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── LIGAÇÃO OFICIAL COM OS TRIBUNAIS (MNI): 7h10, 11h10, 15h10 e 19h10 ────
  // Intimações pendentes (sem abrir: não dá ciência) e movimentações direto do
  // PJe do TJES e do eproc da JFES, com o login da Dra. cadastrado em
  // Configurações. Sem login cadastrado, não faz nada. Login recusado desliga
  // a credencial na hora (não insiste, para não bloquear a senha).
  // Vigia da ponte do TJES (28/11/2026): a cada 10 min, das 7h às 21h. Se a
  // rodada do TJES falhou porque o computador do escritório estava desligado,
  // avisa a equipe uma vez e roda de novo assim que ele voltar (vigiaPonte.ts).
  cron.schedule('5,15,25,35,45,55 7-21 * * *', () => {
    runJob('mni:vigia-ponte', async () => (await import('../services/mni')).vigiarPonteTjesAgora(), { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  cron.schedule('10 7,11,15,19 * * *', () => {
    runJob('monitoramento:tribunais-mni', async () => {
      // Demanda dativa com número vira processo monitorado antes da rodada (21/12/2026):
      // assim o tribunal já lê o processo e completa a ficha do assistido. Falha aqui não para o MNI.
      let dativos: any = null;
      try { dativos = await (await import('../services/dativoNoProcesso')).ligarDativosAosProcessos(); }
      catch (e: any) { dativos = { erro: e?.message || String(e) }; }
      const { rodarMonitoramentoMniAgora } = await import('../services/mni');
      const r = await rodarMonitoramentoMniAgora();
      return r && typeof r === 'object' ? { ...r, dativos } : r;
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── diário 07:20 (Brasília): prazo confirmado em processo SEM caso vinculado
  // fica fora dos avisos 30/15/7/3/1 — este alerta escala até vincularem ── CRÍTICO
  cron.schedule('20 7 * * *', () => {
    runJob('prazos:sem-caso', async () => {
      const { alertarPrazosSemCaso } = await import('../services/prazoSemCasoService');
      return await alertarPrazosSemCaso();
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── diário 07:40 (Brasília): fase sugerida à frente da fase manual há 3+ dias
  cron.schedule('40 7 * * *', () => {
    runJob('processos:fase-divergente', async () => {
      const { alertarFaseDivergente } = await import('../services/faseDivergenteService');
      const r = await alertarFaseDivergente();
      return { 'processos com fase desatualizada': r.divergentes, 'avisos enviados hoje': r.avisos };
    }, { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── vigia do monitoramento: 13h30 e 20h30 (Brasília) ── CRÍTICO ────────────
  // O monitoramento roda de hora em hora das 07h às 20h. Se travar ou parar
  // sem lançar erro, nenhuma rodada 'ok' aparece em job_runs — e ninguém era
  // avisado (só olhando a tela de saúde). A janela de 6h cobre as 6+ rodadas
  // esperadas antes de cada checagem. Falha aqui avisa os admins (runJob).
  cron.schedule('30 13,20 * * *', () => {
    runJob('monitoramento:vigia', async () => {
      const [[r]] = await db.query(
        `SELECT COUNT(*) AS n FROM job_runs
          WHERE job IN ('monitoramento:processos','monitoramento:processos-pre-briefing')
            AND status = 'ok' AND ran_at >= NOW() - INTERVAL 6 HOUR`
      ) as any;
      if (Number(r?.n) === 0) {
        throw new Error('O monitoramento de processos não completou nenhuma rodada nas últimas 6 horas — novas movimentações e prazos podem estar passando batido. Veja Configurações → Saúde das rotinas e o log do servidor.');
      }
      return { rodadas_ok_6h: Number(r.n) };
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── monitoramento por E-MAIL (item 7 — plano B do DJEN): 08h, 12h, 16h e 19h
  // (eram 2x/dia; desde 18/11/2026 é a via do Push do TRT17, que não tem MNI).
  // Só roda de verdade depois que a Dra. Letícia conectar a caixa de e-mail
  // em Configurações — se não houver conexão ativa, o serviço não faz nada
  // (ver runCourtEmailScan). Frequência mais baixa que o DJEN de propósito:
  // é um plano B, não a via principal.
  cron.schedule('0 8,12,16,19 * * *', () => {
    runJob('monitoramento:processos-email', async () => {
      const { runCourtEmailScan } = await import('../services/courtEmailMonitorService');
      return await runCourtEmailScan();
    });
  }, { timezone: 'America/Sao_Paulo' });

  // ── LGPD: expurgo mensal (dia 1, 04h) — elimina dado pessoal sem finalidade.
  // Cirúrgico: NÃO toca em processo, procuração, contrato, documento nem
  // financeiro (dever de guarda / podem ser prova). Ver retentionService.
  cron.schedule('0 4 1 * *', () => {
    runJob('lgpd:expurgo-mensal', async () => {
      const { runRetention } = await import('../services/retentionService');
      const r = await runRetention(false);
      return { linhas: r.total, politicas: r.itens.filter((i) => i.linhas > 0).length };
    }, { critica: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── semanal (domingo, 03h): apaga log de rotina (job_runs) com mais de 60
  // dias — é só telemetria técnica (rotina rodou/deu erro), sem ligação com
  // cliente/processo/financeiro. Sozinha já tinha passado de 21 mil linhas em
  // 3 semanas e era o maior consumidor de espaço do banco no Railway.
  // Pastas do Drive dos casos em produção: a cada 30 min (7h–21h) traz os arquivos
  // novos para o caso, sem precisar de botão (pedido da Jessica, 30/10/2026).
  cron.schedule('25,55 7-21 * * *', () => {
    runJob('producao:pastas-drive', async () => (await import('../services/peticaoBuilder')).sincronizarPastasEmProducao(), { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  // Alarme de disco (Dr. Bento): todo dia às 8h05; avisa a partir de 85%.
  // Em 16/10/2026 o cache de build do Docker do Orbit levou o disco a 81% sem ninguém ver.
  cron.schedule('5 8 * * *', () => {
    runJob('manutencao:disco', async () => {
      const { usoDoDisco, avisoDisco } = await import('../services/discoServidor');
      const u = usoDoDisco('/');
      const aviso = avisoDisco(u);
      if (aviso) await (await import('../services/backupRotina')).avisarBackup(aviso.titulo, aviso.texto);
      return { ...u, avisou: !!aviso };
    }, { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  cron.schedule('0 3 * * 0', () => {
    runJob('manutencao:job-runs-antigos', async () => {
      const [r] = await db.query('DELETE FROM job_runs WHERE ran_at < NOW() - INTERVAL 60 DAY') as any;
      return { apagados: r.affectedRows };
    }, { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── semanal (domingo, 03h10): apaga log técnico do monitoramento
  // (monitoring_logs) com mais de 30 dias — "checou o processo X, sem
  // novidade/erro". A movimentação real do processo fica em
  // process_movements, que essa faxina NÃO toca.
  cron.schedule('10 3 * * 0', () => {
    runJob('manutencao:monitoring-logs-antigos', async () => {
      const [r] = await db.query('DELETE FROM monitoring_logs WHERE executed_at < NOW() - INTERVAL 30 DAY') as any;
      return { apagados: r.affectedRows };
    }, { silencioso: true });
  }, { timezone: 'America/Sao_Paulo' });

  // ── a cada 10 min: recupera sozinho mídia do WhatsApp que falhou ao baixar
  // (últimas 48h). Erro persistente reportado em 25/09/2026 — falha da Uazapi
  // costuma ser passageira, então tentar de novo depois resolve sem ninguém.
  // Espelho do WhatsApp (22/12/2026): a cada 3 min confere as conversas recentes com a
  // Uazapi e grava o que se perdeu (publicação, queda de conexão) e o ✓✓. De madrugada,
  // uma conferência larga. Só lê e grava: nunca envia nada.
  cron.schedule('*/3 * * * *', () => {
    runJob('whatsapp:espelhar', async () => (await import('../services/espelhoWhatsapp')).espelharRecentes(15, 40), { silencioso: true });
  });
  // Dados do WhatsApp: classifica (tipo, canal, área, assunto) as conversas que mudaram. Só lê e grava.
  cron.schedule('25 * * * *', () => {
    runJob('whatsapp:dados', async () => (await import('../services/dadosWhatsappServico')).classificarConversas(40), { silencioso: true });
  });
  cron.schedule('20 4 * * *', () => {
    runJob('whatsapp:espelhar-tudo', async () => (await import('../services/espelhoWhatsapp')).espelharRecentes(150, 200), { silencioso: true });
  });

  cron.schedule('*/10 * * * *', () => {
    runJob('whatsapp:midias-falhadas', async () => {
      const { reprocessarMidiasFalhadas } = await import('../routes/whatsapp-webhook');
      return await reprocessarMidiasFalhadas();
    }, { silencioso: true });
  });

  // ── a cada hora: lembrete de 24h pra pendência de WhatsApp sem resposta
  // (hoje só o opt-in de newsletter na recusa de proposta) — pedido da
  // Dra. Letícia: se não respondeu Sim/Não em 24h, manda UM lembrete antes
  // de desistir de vez na janela de 7 dias que já existia.
  cron.schedule('0 * * * *', () => {
    runJob('whatsapp:lembrete-pendencia', async () => {
      const { sendPendingReplyReminders } = await import('../services/pendingWhatsappReminderService');
      return await sendPendingReplyReminders();
    });
  });

  // ── a cada hora: proposta em análise há 7+ dias → perdida (inativa) ───────
  cron.schedule('30 * * * *', () => {
    runJob('comercial:propostas-expiradas', async () => {
      // loss_reason = 'sumiu' (proposta em análise 7+ dias sem decisão é
      // exatamente esse motivo) — COALESCE preserva um motivo que a
      // advogada já tenha registrado manualmente antes deste job rodar.
      // Achado da revisão final do sub-projeto "motivo de perda
      // estruturado": sem isso, todo lead perdido por este cron ficava
      // com loss_reason NULL, invisível na quebra por motivo do
      // dashboard comercial — divergindo do total geral de perdidos.
      const [r] = await db.query(`
        UPDATE leads
        SET status = 'perdida', analise_since = NULL, loss_reason = COALESCE(loss_reason, 'sumiu')
        WHERE status = 'proposta_em_analise'
          AND analise_since IS NOT NULL
          AND analise_since < (NOW() - INTERVAL 7 DAY)
      `) as any;
      return { expiradas: r.affectedRows };
    }, { silencioso: true });
  });
}

/** Roda todas as checagens de notificação imediatamente (usado pelo botão "verificar agora"). */
export async function runNotificationChecks(): Promise<{ generated: number; dispatched: number }> {
  await deadlineCounterService.updateAllCounters();
  await generateDeadlineAlerts();
  await alertUpcomingEvents();
  const pending = await notificationService.getPending();
  for (const n of pending) {
    await notificationService.dispatch(n);
  }
  return { generated: pending.length, dispatched: pending.length };
}

async function generateDeadlineAlerts() {
  const [deadlines] = await db.query(`
    SELECT d.id, d.description, d.deadline_date, d.user_id,
           c.case_number, ns.reminder_minutes_before, ts.enabled AS telegram_enabled
    FROM deadlines d
    JOIN cases c ON c.id = d.case_id
    JOIN notification_settings ns ON ns.user_id = d.user_id
    LEFT JOIN telegram_settings ts ON ts.user_id = d.user_id
    WHERE d.status = 'pendente'
      AND d.deadline_date BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 3 DAY)
      AND NOT EXISTS (
        SELECT 1 FROM notifications n
        WHERE n.deadline_id = d.id AND n.status IN ('pendente','enviada')
          AND n.scheduled_at >= NOW() - INTERVAL (CASE WHEN TIMESTAMPDIFF(HOUR, NOW(), d.deadline_date) <= 24 THEN 1 ELSE 6 END) HOUR
      )
  `) as any;

  for (const d of deadlines) {
    const daysLeft = Math.ceil(
      (new Date(d.deadline_date).getTime() - Date.now()) / 86_400_000
    );
    await notificationService.create({
      userId:      d.user_id,
      deadlineId:  d.id,
      title:       nivelUrgencia(daysLeft - 1) === 'critico'
        ? `🚨 URGENTE: prazo processual em menos de 24h`
        : nivelUrgencia(daysLeft - 1) === 'alto'
          ? `🚨 Prazo processual em ${daysLeft} ${plural(daysLeft, 'dia(s)', { semNumero: true })}`
          : `Prazo processual em ${daysLeft} ${plural(daysLeft, 'dia(s)', { semNumero: true })}`,
      message:     `${d.description} — Processo ${d.case_number}`,
      notificationType: 'prazo_proximo',
      channel:     'sistema',
      scheduledAt: new Date(),
    });

    if (d.telegram_enabled) {
      await telegramNotificationService.sendPrazoProcessual(d.user_id, {
        caseRef: d.case_number,
        daysLeft,
      });
    }
  }
  return { alertas: deadlines.length };
}

// Ideia 5 da auditoria de Processos e prazos (28/09/2026): ao virar "vencido"
// só mudava a cor na lista. Agora dispara UM aviso forte, uma única vez por
// prazo (dedupe por deadline_id + tipo). Janela de 2 dias evita despejar aviso
// de todo prazo antigo já vencido na 1ª execução.
async function alertOverdueDeadlines() {
  const [vencidos] = await db.query(`
    SELECT d.id, d.description, d.deadline_date, d.user_id, c.case_number
    FROM deadlines d
    JOIN cases c ON c.id = d.case_id
    WHERE d.status = 'pendente'
      AND d.deadline_date < NOW()
      AND d.deadline_date >= NOW() - INTERVAL 2 DAY
      AND NOT EXISTS (
        SELECT 1 FROM notifications n
        WHERE n.deadline_id = d.id AND n.notification_type = 'prazo_vencido'
      )
  `) as any;
  for (const d of vencidos) {
    await notificationService.create({
      userId:      d.user_id,
      deadlineId:  d.id,
      title:       '🚨 PRAZO VENCIDO',
      message:     `${d.description} — Processo ${d.case_number}. O prazo venceu e ainda está pendente: verifique agora se foi cumprido e dê baixa, ou tome providência.`,
      notificationType: 'prazo_vencido',
      channel:     'sistema',
      scheduledAt: new Date(),
    });
    await telegramNotificationService.sendPrazoVencido(d.user_id, { caseRef: d.case_number, description: d.description }).catch(() => {});
  }
  return { vencidos: vencidos.length };
}

async function alertUpcomingEvents() {
  const [events] = await db.query(`
    SELECT ce.id, ce.title, ce.event_type, ce.start_datetime, ce.user_id,
           cl.name AS client_name, ts.enabled AS telegram_enabled,
           ns.reminder_minutes_before
    FROM calendar_events ce
    JOIN notification_settings ns ON ns.user_id = ce.user_id
    LEFT JOIN clients cl ON cl.id = ce.client_id
    LEFT JOIN telegram_settings ts ON ts.user_id = ce.user_id
    WHERE ce.event_type IN ('reuniao', 'audiencia')
      AND ce.start_datetime BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 65 MINUTE)
      AND NOT EXISTS (
        SELECT 1 FROM notifications n
        WHERE n.calendar_event_id = ce.id AND n.notification_type LIKE '%proxima%'
          AND n.created_at >= NOW() - INTERVAL 70 MINUTE
      )
  `) as any;

  for (const ev of events) {
    const minutesLeft = Math.round(
      (new Date(ev.start_datetime).getTime() - Date.now()) / 60_000
    );
    await notificationService.create({
      userId:          ev.user_id,
      calendarEventId: ev.id,
      title:           `${ev.event_type === 'audiencia' ? 'Audiência' : 'Reunião'} em ${minutesLeft} min`,
      message:         `${ev.title}${ev.client_name ? ` — ${ev.client_name}` : ''}`,
      notificationType: `${ev.event_type}_proxima`,
      channel:         'som',
      scheduledAt:     new Date(),
    });

    if (ev.telegram_enabled) {
      if (ev.event_type === 'reuniao') {
        await telegramNotificationService.sendReuniaoProxima(ev.user_id, {
          clientName: ev.client_name ?? ev.title,
          minutesLeft,
        });
      } else {
        await telegramNotificationService.sendAudienciaProxima(ev.user_id, {
          caseRef: ev.title,
          minutesLeft,
        });
      }
    }
  }
  return { eventos: events.length };
}

async function alertOverdueItems() {
  // Cobranças vencidas
  const [cobrancas] = await db.query(`
    SELECT fr.id, fr.valor, fr.user_id, cl.name AS client_name, ts.enabled AS telegram_enabled
    FROM financial_records fr
    JOIN clients cl ON cl.id = fr.client_id
    LEFT JOIN telegram_settings ts ON ts.user_id = fr.user_id
    WHERE fr.tipo = 'receita' AND fr.status = 'pendente'
      AND fr.due_date < CURDATE()
      AND NOT EXISTS (
        SELECT 1 FROM notifications n
        WHERE n.notification_type = 'cobranca_vencida'
          AND n.client_id = fr.client_id AND DATE(n.created_at) = CURDATE()
      )
  `) as any;

  for (const c of cobrancas) {
    if (c.telegram_enabled) {
      await telegramNotificationService.sendCobrancaVencida(c.user_id, {
        clientName: c.client_name,
        value: Number(c.valor).toFixed(2),
      });
    }
  }
  return { vencidas: cobrancas.length };
}
