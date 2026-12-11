/**
 * Trabalho demorado pedido pelo Claude (conector MCP, 11/12/2026). O conector espera no máximo
 * 60 s; a primeira leitura dos documentos de um cliente pode passar disso. Aqui o trabalho roda
 * no servidor e fica guardado por alguns minutos: se não terminar a tempo, a resposta diz
 * "preparando" e a próxima chamada pega o mesmo trabalho (em curso ou pronto), sem refazer.
 * Testes: tests/preparoEmSegundoPlano.test.mjs.
 */
interface Entrada { p: Promise<unknown>; inicio: number; fim: number | null }

export function criarPreparo(opcoes: { validadeMs?: number; agora?: () => number } = {}) {
  const validade = opcoes.validadeMs ?? 10 * 60_000;
  const agora = opcoes.agora ?? Date.now;
  const guardados = new Map<string, Entrada>();

  function limpar() {
    const t = agora();
    for (const [k, e] of guardados) if (e.fim != null && t - e.fim > validade) guardados.delete(k);
  }

  return async function preparar<T>(chave: string, fazer: () => Promise<T>, o: { esperaMs?: number; novo?: boolean } = {}):
    Promise<{ pronto: true; valor: T; segundos: number } | { pronto: false; segundos: number }> {
    limpar();
    let e = guardados.get(chave);
    if (o.novo && e?.fim != null) { guardados.delete(chave); e = undefined; }
    if (!e) {
      const entrada: Entrada = { p: Promise.resolve(), inicio: agora(), fim: null };
      entrada.p = fazer().then(
        (v) => { entrada.fim = agora(); return v; },
        (err) => { guardados.delete(chave); throw err; },
      );
      entrada.p.catch(() => {}); // erro de quem ninguém espera não derruba o servidor
      guardados.set(chave, entrada);
      e = entrada;
    }
    const segundos = () => Math.round((agora() - e!.inicio) / 1000);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const espera = new Promise<'tempo'>((r) => { timer = setTimeout(() => r('tempo'), o.esperaMs ?? 45_000); });
    try {
      const r = await Promise.race([e.p.then((v) => ({ v })), espera]);
      if (r === 'tempo') return { pronto: false, segundos: segundos() };
      return { pronto: true, valor: r.v as T, segundos: segundos() };
    } finally { clearTimeout(timer); }
  };
}

/** O preparo usado pelas rotas do Claude. */
export const preparoClaude = criarPreparo();
