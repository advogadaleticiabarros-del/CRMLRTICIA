/**
 * Atendente virtual respondendo sozinha (22/12/2026, pedido da Jessica: "atender os
 * clientes que venham do blog, site, Google, toda e qualquer campanha ou canal exceto
 * indicação [...] às vezes são só dúvidas que não preciso mobilizar a Dra.").
 *
 * É a única exceção à ordem de 19/10/2026 ("nenhuma mensagem sem consentimento"): o
 * consentimento é ligar esta chave na tela. Nasce DESLIGADA. Na dúvida, não envia: a
 * resposta fica como sugestão na conversa, como antes.
 *
 * Limites da OAB (Provimento 205/2021 e Recomendação 001/2024): só dúvidas iniciais e
 * informação geral, apresentando-se como assistente virtual; nunca se passa pela Dra.
 * nem analisa o caso. Dúvida jurídica só sai com resposta do cofre, que vem de fonte
 * oficial (cofreRespostas.ts). Regras puras; quem envia é atendenteServico.
 */
export interface ConfigAutomatico {
  ligado: boolean;
  /** 'sempre' ou 'fora' (só fora do expediente: antes das 8h, depois das 18h e fim de semana) */
  horario: 'sempre' | 'fora';
  maxPorContato: number;
  /** O que ela pode informar: endereço, horário, áreas, como funciona a consulta. */
  informacoes: string;
}
export const CONFIG_PADRAO: ConfigAutomatico = { ligado: false, horario: 'sempre', maxPorContato: 6, informacoes: '' };

export function lerConfig(v: unknown): ConfigAutomatico {
  let o: any = v;
  if (typeof v === 'string') { try { o = JSON.parse(v); } catch { o = null; } }
  return {
    ligado: o?.ligado === true, horario: o?.horario === 'fora' ? 'fora' : 'sempre',
    maxPorContato: Math.min(20, Math.max(1, Math.round(Number(o?.maxPorContato)) || CONFIG_PADRAO.maxPorContato)),
    informacoes: String(o?.informacoes || '').slice(0, 3000),
  };
}

export const semAcento = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** De onde a pessoa veio: o cadastro manda; sem cadastro, o que ela escreveu. */
export function origemDoContato(fonte: string | null, mensagens: string[]): 'indicacao' | 'campanha' | 'desconhecida' {
  const f = semAcento(fonte || ''), t = semAcento(mensagens.join(' '));
  if (f === 'indicacao' || /\bindic(ou|aram|acao|ad[oa])\b|me passou (o |seu |este )?(contato|numero|telefone)|(cliente|amig[oa]|irm[ao]|prim[oa]|colega) (de voces|da dra|sua)/.test(t)) return 'indicacao';
  if (['site', 'google', 'instagram', 'facebook', 'blog', 'meta', 'campanha', 'landing', 'ebook', 'e-book'].some((x) => f.includes(x))) return 'campanha';
  if (/\b(site|blog|google|instagram|facebook|anuncio|artigo|post|e-?book|newsletter)\b/.test(t)) return 'campanha';
  return 'desconhecida';
}

/** Assuntos que só a Dra. trata, mesmo com a chave ligada. */
const SO_COM_GENTE: [RegExp, string][] = [
  [/audiencia|intima|citac|citad[oa]|oficial de justica|mandado|prazo|liminar/, 'fala de prazo, audiência ou intimação'],
  [/pres[oa]\b|prisao|delegacia|flagrante|medida protetiva|agress|violencia|ameac|suicid|me matar/, 'situação urgente ou de risco'],
  [/falar com (a |uma )?(dra|doutora|advogad|pessoa|atendente|alguem|humano)|quero falar com/, 'pediu para falar com uma pessoa'],
  [/reclama|processar voces|procon|oab|absurdo|descaso|golpe/, 'reclamação ou desconfiança'],
  [/quanto (custa|cobra|fica|e)|honorari|valor da consulta|preco|desconto|parcela/, 'pergunta de valores'],
];

export interface SituacaoAutomatica {
  config: ConfigAutomatico; tipoContato: 'cliente' | 'possivel_cliente' | 'novo'; origem: ReturnType<typeof origemDoContato>;
  ultimaDoCliente: string; temMidia: boolean; resposta: string; urgente: boolean; encaminhar: string | null; alertas: string[];
  /** respostas automáticas já dadas a este contato nas últimas 24 h */
  jaRespondeu: number;
  /** alguém da equipe já escreveu para este contato, em qualquer data */
  equipeJaConversou: boolean;
  /** triagem ou etapa do quadro: pessoal, parceiro, parte contrária, serviço */
  foraDoAtendimento: boolean;
  /** dúvida jurídica na mensagem: respondida com o cofre, ou o motivo de não ter resposta */
  duvida: { conhecimento: string | null; motivo: string } | null;
  agora: Date;
}

export function foraDoExpediente(d: Date): boolean {
  const l = new Date(d.getTime() - 3 * 3600_000), dia = l.getUTCDay(), h = l.getUTCHours();
  return dia === 0 || dia === 6 || h < 8 || h >= 18;
}

/** "Quem é demitido sem justa causa tem direito a..." é regra geral, não opinião sobre a pessoa. */
const semRegraGeral = (r: string) => r.replace(/\b(quem|todo|toda|(o|a|os|as|um|uma) (trabalhador|empregad|gestante|segurad|consumidor|filh|idos|pessoa|mae|pai|dependente|aposentad)\w*)\b[^.!?]{0,120}?\btem direito/g, '');

/** Pode sair sozinha? Devolve o motivo quando não pode, para a equipe ver na sugestão. */
export function podeResponderSozinha(s: SituacaoAutomatica): { pode: boolean; motivo: string } {
  const nao = (motivo: string) => ({ pode: false, motivo });
  if (!s.config.ligado) return nao('atendimento automático desligado');
  if (s.tipoContato === 'cliente') return nao('já é cliente do escritório');
  if (s.origem === 'indicacao') return nao('veio por indicação');
  if (s.config.horario === 'fora' && !foraDoExpediente(s.agora)) return nao('horário de expediente');
  if (s.foraDoAtendimento) return nao('contato pessoal, parceiro, parte contrária ou serviço');
  if (s.equipeJaConversou) return nao('alguém da equipe já conversa com este contato');
  if (s.jaRespondeu >= s.config.maxPorContato) return nao('limite de respostas automáticas deste contato');
  if (s.temMidia) return nao('mandou foto, áudio ou documento');
  if (s.urgente) return nao('caso urgente');
  if (s.duvida && !s.duvida.conhecimento) return nao(`dúvida jurídica sem resposta no cofre: ${s.duvida.motivo}`);
  if (s.encaminhar) return nao('precisa da Dra. ou da equipe');
  const t = semAcento(s.ultimaDoCliente), assunto = SO_COM_GENTE.find(([rx]) => rx.test(t));
  if (assunto) return nao(assunto[1]);
  if (s.alertas.length) return nao(`a resposta ${s.alertas.join(' e ')}`);
  const r = semAcento(s.resposta);
  if (/\b(sou|aqui e) a (dra\.? |doutora )?leticia\b/.test(r)) return nao('a resposta se passa pela Dra.');
  if (/https?:|www\./.test(r)) return nao('a resposta manda link');
  if (/(voce|vc|a senhora|o senhor) (tem|teria|possui) direito|cabe (acao|processo|recurso)|seu caso (e|esta) (bom|ganho|forte)/.test(r) || /tem direito/.test(semRegraGeral(r))) return nao('a resposta opina sobre o caso');
  if (s.resposta.length > 900) return nao('resposta longa demais');
  return { pode: true, motivo: '' };
}

/** Na primeira resposta automática, a assistente diz o que é. */
export function comApresentacao(resposta: string, primeira: boolean): string {
  if (!primeira || /assistente virtual/i.test(resposta)) return resposta;
  return `Oi! Aqui é a Lívia, assistente virtual do escritório da Dra. Letícia Barros. 😊\n\n${resposta.replace(/^(oi|ol[áa]|bom dia|boa tarde|boa noite)[^\n.!?]{0,30}[.!?]\s*/i, '')}`;
}

/** Regras a mais no pedido à IA quando a resposta pode sair sozinha. */
export function instrucoesAutomatico(c: ConfigAutomatico): string {
  return `ESTA RESPOSTA PODE SAIR SEM REVISÃO. Você é a Lívia, ASSISTENTE VIRTUAL do escritório:
- Escreva no tom da Dra. Letícia, mas nunca diga que é a Dra. nem que é uma pessoa. Se perguntarem, diga que é a assistente virtual e que a Dra. acompanha as conversas.
- Pode explicar em termos gerais como as coisas funcionam (o que é, para que serve, quais documentos costumam ser pedidos, qual o próximo passo no escritório).
- Não analise o caso da pessoa. Para isso: "a Dra. Letícia analisa e te responde por aqui".
- Dúvida jurídica: preencha "duvida" (o CRM busca a resposta em fonte oficial e te devolve). Não responda de memória.
- Outra pergunta fora do que você sabe: preencha "encaminhar":"dra".
- Se ainda não souber como a pessoa chegou ao escritório, pergunte uma vez, com leveza.
${c.informacoes ? `INFORMAÇÕES DO ESCRITÓRIO QUE VOCÊ PODE DAR (não invente outras):\n${c.informacoes}` : 'Sem informações do escritório cadastradas: endereço e horário, só a equipe informa.'}`;
}
