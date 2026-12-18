"""Leitor de extrato da conta Nubank em PDF (texto exportado do app).

Devolve cada movimentação com data, entrada/saída, tipo, contraparte, CPF
parcial (6 dígitos do meio), CNPJ e valor. Não tem dado de ninguém fixo: o
cabeçalho de cada página (titular, agência, conta) é lido da primeira página.

Uso:
    python -c "import pymupdf,sys; print('\\n'.join(p.get_text() for p in pymupdf.open(sys.argv[1])))" MES.pdf > MES.txt
    from ler_extrato_nubank import carregar, conferir
    tx = carregar('pasta_dos_txt')

Conferência obrigatória: conferir(pasta) compara a soma lida com o
"Total de entradas/saídas" impresso no PDF de cada mês (tem de bater ao centavo).
Skill: .claude/skills/separar-extrato-bancario
"""
import re, glob

MES = {'JAN': 1, 'FEV': 2, 'MAR': 3, 'ABR': 4, 'MAI': 5, 'JUN': 6, 'JUL': 7, 'AGO': 8, 'SET': 9, 'OUT': 10, 'NOV': 11, 'DEZ': 12}
AMT = re.compile(r'^\d{1,3}(\.\d{3})*,\d{2}$')
DAY = re.compile(r'^(\d{2}) ([A-Z]{3}) (\d{4})$')
TIPOS = ['Transferência recebida pelo Pix', 'Transferência Recebida', 'Transferência enviada pelo Pix', 'Resgate RDB', 'Aplicação RDB',
         'Pagamento de fatura', 'Compra no débito', 'Crédito em conta', 'Pagamento de boleto efetuado',
         'Estorno - Transferência enviada pelo Pix', 'Estorno', 'Reembolso recebido pelo Pix', 'Débito em conta', 'Transferência enviada',
         'Pagamento efetuado']
RODAPE = ('Tem alguma dúvida', 'Caso a solução', 'disponíveis em', 'metropolitanas)', 'Extrato gerado dia', 'VALORES EM R$', 'CPF', 'Agência', 'Conta')
CABECALHO = re.compile(r'^(\d+ de \d+|\d{2} DE [A-ZÇ]+ DE \d{4}|a|\d{4}|\d{6,10}-\d|•••\.\d{3}\.\d{3}-••)$')


def num(s):
    return float(s.replace('.', '').replace(',', '.'))


def ler(path):
    raw = open(path, encoding='utf-8').read()
    linhas = [l.strip() for l in raw.split('\n')]
    titular = next((l for l in linhas if l), '')
    resumo = {}
    m = re.search(r'Total de saídas\s*Saldo final do período\s*([\d\.,]+)\s*\+([\d\.,]+)\s*\+([\d\.,]+)\s*-([\d\.,]+)', raw)
    if m:
        resumo = dict(saldo_inicial=num(m.group(1)), rendimento=num(m.group(2)), entradas=num(m.group(3)), saidas=num(m.group(4)))
    i = linhas.index('Movimentações') + 1
    tx, data, direcao, buf = [], None, None, []
    for l in linhas[i:]:
        if not l or l == titular or l.startswith(RODAPE) or CABECALHO.match(l):
            continue
        dm = DAY.match(l)
        if dm:
            data = f"{dm.group(3)}-{MES[dm.group(2)]:02d}-{int(dm.group(1)):02d}"; buf = []; continue
        if l in ('Total de entradas', 'Total de saídas'):
            direcao = 'entrada' if 'entradas' in l else 'saida'; buf = []; continue
        if re.match(r'^[+-] [\d\.,]+$', l) or l.startswith('Saldo do dia'):
            buf = []; continue
        if AMT.match(l) and buf:
            txt = ' '.join(buf); achado = None
            for t in sorted(TIPOS, key=len, reverse=True):
                p = txt.find(t)
                if p >= 0:
                    achado = (p, t); break
            if achado and achado[0] > 0 and tx:  # sobra da linha anterior (quebra de página)
                tx[-1]['detalhe'] += ' ' + txt[:achado[0]].strip()
            tipo = achado[1] if achado else buf[0]
            det = txt[achado[0] + len(achado[1]):].strip() if achado else ' '.join(buf[1:])
            tx.append(dict(data=data, direcao=direcao, tipo=tipo, detalhe=det, valor=num(l)))
            buf = []; continue
        buf.append(l)
    return resumo, tx


def _completar(x):
    m = re.search(r'•••\.\s?(\d{3})\.(\d{3})-', x['detalhe'])
    x['cpf_meio'] = (m.group(1) + m.group(2)) if m else ''
    m2 = re.search(r'(\d{2}\.\d{3}\.\d{3}\s?/\d{4}-\d{2})', x['detalhe'])
    x['cnpj'] = m2.group(1).replace(' ', '') if m2 else ''
    nome = re.split(r' - ', x['detalhe'])[0].strip() if x['detalhe'] else ''
    x['contraparte'] = re.sub(r'^[\d\.]+ ', '', nome) or x['tipo']
    return x


def carregar(pasta):
    tx = []
    for f in sorted(glob.glob(pasta + '/*.txt')):
        tx += ler(f)[1]
    tx.sort(key=lambda x: (x['data'], x['direcao']))
    for i, x in enumerate(tx, 1):
        x['id'] = i
        _completar(x)
    return tx


def conferir(pasta):
    """Lista (arquivo, lido_entradas, impresso_entradas, lido_saidas, impresso_saidas, ok)."""
    out = []
    for f in sorted(glob.glob(pasta + '/*.txt')):
        r, t = ler(f)
        e = round(sum(x['valor'] for x in t if x['direcao'] == 'entrada'), 2)
        s = round(sum(x['valor'] for x in t if x['direcao'] == 'saida'), 2)
        ok = bool(r) and abs(e - r['entradas']) < 0.01 and abs(s - r['saidas']) < 0.01
        out.append((f, e, r.get('entradas'), s, r.get('saidas'), ok))
    return out


# ── OFX (exportado pelo app: Extrato → Exportar → OFX) ─────────────────────
def ler_ofx(path):
    """Devolve (saldo_final, data_saldo, inicio, fim, [movimentações no mesmo formato do PDF])."""
    raw = open(path, encoding='utf-8').read()
    tag = lambda t, s: (re.search(rf'<{t}>([^<\r\n]*)', s) or [None, ''])[1].strip()
    tx = []
    for bloco in re.findall(r'<STMTTRN>(.*?)</STMTTRN>', raw, re.S):
        v = float(tag('TRNAMT', bloco)); d = tag('DTPOSTED', bloco)[:8]; memo = tag('MEMO', bloco)
        partes = memo.split(' - ', 1)
        tipo = partes[0].strip()
        if tipo.startswith('Estorno'):
            tipo, det = memo, ''
        tx.append(dict(data=f'{d[:4]}-{d[4:6]}-{d[6:8]}', direcao='entrada' if v > 0 else 'saida', tipo=tipo,
                       detalhe=partes[1].strip() if len(partes) > 1 and not tipo.startswith('Estorno') else '', valor=round(abs(v), 2),
                       fitid=tag('FITID', bloco)))
    bal = re.search(r'<LEDGERBAL>\s*<BALAMT>([-\d\.]+)</BALAMT>\s*<DTASOF>(\d{8})', raw)
    return (float(bal.group(1)) if bal else None, bal.group(2) if bal else None, tag('DTSTART', raw)[:8], tag('DTEND', raw)[:8], tx)


def carregar_ofx(arquivos, primeiro_id=1):
    tx = []
    for f in arquivos:
        tx += ler_ofx(f)[4]
    tx.sort(key=lambda x: (x['data'], x['direcao']))
    for i, x in enumerate(tx, primeiro_id):
        x['id'] = i
        _completar(x)
    return tx
