const express = require("express");
const pool = require("../db");
const {
  LAYOUT_ESPERADO_IMPORTACAO,
  buscarTitulosTD,
  parseListaTitulosDetalhado,
  inspecionarLayoutRecebido,
} = require("../services/tesouroService");
const { buscarTaxasCompletas } = require("../services/bcbService");
const { simularCompleto } = require("../services/simuladorService");

const router = express.Router();

async function gravarTitulos(titulos) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const t of titulos) {
      await conn.query(
        `INSERT INTO titulos (nome, vencimento, taxa_rendimento, preco_unitario, taxa_tipo, atualizado_em)
         VALUES (?, ?, ?, ?, ?, NOW())
         ON DUPLICATE KEY UPDATE
           taxa_rendimento = VALUES(taxa_rendimento),
           preco_unitario  = VALUES(preco_unitario),
           taxa_tipo       = VALUES(taxa_tipo),
           atualizado_em   = NOW()`,
        [t.nome, t.vencimento, t.taxa_rendimento, t.preco_unitario, t.taxa_tipo]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function registrarLogImportacao({
  origem,
  acao,
  status,
  httpStatus = null,
  nomeArquivo = null,
  tamanhoBytes = null,
  layoutRecebido = null,
  conteudoBruto = null,
  dadosImportados = null,
  qtdRecebidos = 0,
  qtdImportados = 0,
  qtdIgnorados = 0,
  mensagemErro = null,
  duracaoMs = null,
}) {
  try {
    const layoutCompativel = layoutRecebido && typeof layoutRecebido.compativel === "boolean"
      ? (layoutRecebido.compativel ? 1 : 0)
      : null;

    const [res] = await pool.query(
      `INSERT INTO logs_importacao_titulos
         (origem, acao, status, http_status, nome_arquivo, tamanho_bytes,
          layout_esperado, layout_recebido, layout_compativel,
          conteudo_bruto, dados_importados,
          qtd_recebidos, qtd_importados, qtd_ignorados, mensagem_erro, duracao_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        origem,
        acao,
        status,
        httpStatus,
        nomeArquivo,
        tamanhoBytes,
        JSON.stringify(LAYOUT_ESPERADO_IMPORTACAO),
        layoutRecebido ? JSON.stringify(layoutRecebido) : null,
        layoutCompativel,
        conteudoBruto,
        dadosImportados ? JSON.stringify(dadosImportados) : null,
        qtdRecebidos,
        qtdImportados,
        qtdIgnorados,
        mensagemErro,
        duracaoMs,
      ]
    );
    return res.insertId;
  } catch (logErr) {
    console.error("Falha ao gravar log de importacao:", logErr.message);
    return null;
  }
}

// GET /api/titulos - titulos gravados no MySQL
router.get("/titulos", async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, nome, vencimento, taxa_rendimento, preco_unitario, taxa_tipo, atualizado_em
     FROM titulos ORDER BY vencimento`
  );
  res.json(rows);
});

// GET /api/titulos/logs - historico resumido das importacoes (com filtro de periodo e mensagem_erro)
router.get("/titulos/logs", async (req, res) => {
  const { dataInicio, dataFim, mensagemErro } = req.query;
  const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;

  if (dataInicio && !isoDateRe.test(String(dataInicio))) {
    return res.status(400).json({ erro: "dataInicio invalida. Use o formato AAAA-MM-DD." });
  }
  if (dataFim && !isoDateRe.test(String(dataFim))) {
    return res.status(400).json({ erro: "dataFim invalida. Use o formato AAAA-MM-DD." });
  }
  if (dataInicio && dataFim && String(dataInicio) > String(dataFim)) {
    return res.status(400).json({ erro: "A data inicial nao pode ser maior que a data final." });
  }

  const where = [];
  const params = [];

  if (dataInicio) {
    where.push("criado_em >= ?");
    params.push(`${dataInicio} 00:00:00`);
  }
  if (dataFim) {
    where.push("criado_em <= ?");
    params.push(`${dataFim} 23:59:59`);
  }
  if (mensagemErro && String(mensagemErro).trim()) {
    where.push("mensagem_erro LIKE ?");
    params.push(`%${String(mensagemErro).trim()}%`);
  }

  const sqlWhere = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [rows] = await pool.query(
    `SELECT id, origem, acao, status, http_status, nome_arquivo, tamanho_bytes,
            layout_compativel, qtd_recebidos, qtd_importados, qtd_ignorados,
            mensagem_erro, duracao_ms, criado_em
     FROM logs_importacao_titulos
     ${sqlWhere}
     ORDER BY id DESC
     LIMIT 100`,
    params
  );
  res.json(rows);
});

// GET /api/titulos/logs/:id - detalhe completo do log (layouts e conteudo bruto/importado)
router.get("/titulos/logs/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ erro: "ID de log invalido." });
  }
  const [rows] = await pool.query(
    "SELECT * FROM logs_importacao_titulos WHERE id = ?",
    [id]
  );
  if (!rows.length) {
    return res.status(404).json({ erro: "Log nao encontrado." });
  }
  res.json(rows[0]);
});

// POST /api/titulos/atualizar - importa taxas direto do site do Tesouro Direto
router.post("/titulos/atualizar", async (req, res) => {
  const inicio = Date.now();
  const acao = (req.body && req.body.acao) || "CLICK_BTN_ATUALIZAR";
  try {
    const resultado = await buscarTitulosTD();
    const { titulos, conteudoBruto, layoutRecebido, httpStatus, qtdRecebidos, qtdIgnorados } = resultado;
    const tamanhoBytes = conteudoBruto != null ? Buffer.byteLength(conteudoBruto, "utf8") : null;

    if (!titulos.length) {
      const msg = "Resposta do Tesouro Direto nao trouxe titulos validos.";
      const logId = await registrarLogImportacao({
        origem: "TESOURO_DIRETO_BOTAO",
        acao,
        status: "ERRO",
        httpStatus,
        tamanhoBytes,
        layoutRecebido,
        conteudoBruto,
        dadosImportados: [],
        qtdRecebidos,
        qtdImportados: 0,
        qtdIgnorados,
        mensagemErro: msg,
        duracaoMs: Date.now() - inicio,
      });
      return res.status(502).json({ erro: msg, logId });
    }

    await gravarTitulos(titulos);
    const logId = await registrarLogImportacao({
      origem: "TESOURO_DIRETO_BOTAO",
      acao,
      status: qtdIgnorados > 0 ? "PARCIAL" : "SUCESSO",
      httpStatus,
      tamanhoBytes,
      layoutRecebido,
      conteudoBruto,
      dadosImportados: titulos,
      qtdRecebidos,
      qtdImportados: titulos.length,
      qtdIgnorados,
      duracaoMs: Date.now() - inicio,
    });
    res.json({ importados: titulos.length, titulos, logId });
  } catch (e) {
    const det = e.detalhesImportacao || {};
    const tamanhoBytes = det.conteudoBruto != null ? Buffer.byteLength(det.conteudoBruto, "utf8") : null;
    const logId = await registrarLogImportacao({
      origem: "TESOURO_DIRETO_BOTAO",
      acao,
      status: "ERRO",
      httpStatus: det.httpStatus ?? null,
      tamanhoBytes,
      layoutRecebido: det.layoutRecebido ?? null,
      conteudoBruto: det.conteudoBruto ?? null,
      qtdRecebidos: det.qtdRecebidos ?? 0,
      qtdImportados: 0,
      qtdIgnorados: det.qtdIgnorados ?? 0,
      mensagemErro: e.message,
      duracaoMs: Date.now() - inicio,
    });
    res.status(502).json({ erro: `Falha ao importar do Tesouro Direto: ${e.message}`, logId });
  }
});

// POST /api/titulos/importar - alternativa quando o site bloqueia (403):
// recebe envelope com arquivo/conteudoBruto ou JSON direto no body
router.post("/titulos/importar", async (req, res) => {
  const inicio = Date.now();
  const ehEnvelope = req.body && typeof req.body === "object" && typeof req.body.conteudoBruto === "string";
  const acao = (ehEnvelope && req.body.acao) || "SELECIONAR_ARQUIVO_JSON";
  const nomeArquivo = (ehEnvelope && req.body.arquivo && req.body.arquivo.nome) || null;
  const conteudoBruto = ehEnvelope ? req.body.conteudoBruto : JSON.stringify(req.body ?? null);
  const tamanhoBytes =
    (ehEnvelope && req.body.arquivo && Number.isFinite(Number(req.body.arquivo.tamanho))
      ? Number(req.body.arquivo.tamanho)
      : null) ?? (conteudoBruto != null ? Buffer.byteLength(conteudoBruto, "utf8") : null);

  let jsonPayload = null;
  let layoutRecebido = null;

  try {
    if (ehEnvelope) {
      try {
        jsonPayload = JSON.parse(conteudoBruto);
      } catch (parseErr) {
        layoutRecebido = inspecionarLayoutRecebido(null, conteudoBruto);
        const msg = `Arquivo invalido (erro de JSON): ${parseErr.message}`;
        const logId = await registrarLogImportacao({
          origem: "ARQUIVO_JSON",
          acao,
          status: "ERRO",
          httpStatus: 400,
          nomeArquivo,
          tamanhoBytes,
          layoutRecebido,
          conteudoBruto,
          mensagemErro: msg,
          duracaoMs: Date.now() - inicio,
        });
        return res.status(400).json({ erro: msg, logId });
      }
    } else {
      jsonPayload = req.body;
    }

    layoutRecebido = inspecionarLayoutRecebido(jsonPayload, conteudoBruto);
    const { titulos, qtdRecebidos, qtdIgnorados } = parseListaTitulosDetalhado(jsonPayload);

    if (!titulos.length) {
      const msg = "Arquivo invalido: nenhum titulo encontrado no JSON.";
      const logId = await registrarLogImportacao({
        origem: "ARQUIVO_JSON",
        acao,
        status: "ERRO",
        httpStatus: 400,
        nomeArquivo,
        tamanhoBytes,
        layoutRecebido,
        conteudoBruto,
        dadosImportados: [],
        qtdRecebidos,
        qtdImportados: 0,
        qtdIgnorados,
        mensagemErro: msg,
        duracaoMs: Date.now() - inicio,
      });
      return res.status(400).json({ erro: msg, logId });
    }

    await gravarTitulos(titulos);
    const logId = await registrarLogImportacao({
      origem: "ARQUIVO_JSON",
      acao,
      status: qtdIgnorados > 0 ? "PARCIAL" : "SUCESSO",
      httpStatus: 200,
      nomeArquivo,
      tamanhoBytes,
      layoutRecebido,
      conteudoBruto,
      dadosImportados: titulos,
      qtdRecebidos,
      qtdImportados: titulos.length,
      qtdIgnorados,
      duracaoMs: Date.now() - inicio,
    });
    res.json({ importados: titulos.length, titulos, logId });
  } catch (e) {
    const logId = await registrarLogImportacao({
      origem: "ARQUIVO_JSON",
      acao,
      status: "ERRO",
      httpStatus: 500,
      nomeArquivo,
      tamanhoBytes,
      layoutRecebido,
      conteudoBruto,
      mensagemErro: e.message,
      duracaoMs: Date.now() - inicio,
    });
    res.status(400).json({ erro: `Falha ao processar arquivo: ${e.message}`, logId });
  }
});

async function buscarUltimasTaxasDoBanco() {
  const [rows] = await pool.query(
    `SELECT indicador, valor, data_referencia, atualizado_em
     FROM taxas
     ORDER BY atualizado_em DESC, data_referencia DESC, id DESC`
  );
  const porIndicador = new Map();
  for (const r of rows) {
    if (!porIndicador.has(r.indicador)) {
      porIndicador.set(r.indicador, r);
    }
  }
  return [...porIndicador.values()].sort((a, b) => a.indicador.localeCompare(b.indicador));
}

// GET /api/taxas/salvas - taxas ja gravadas na tabela taxas do MySQL
router.get("/taxas/salvas", async (req, res) => {
  try {
    const tabela_taxas = await buscarUltimasTaxasDoBanco();
    res.json({ tabela_taxas });
  } catch (e) {
    res.status(500).json({ erro: `Falha ao consultar tabela taxas: ${e.message}`, tabela_taxas: [] });
  }
});

// GET /api/taxas - Selic, Meta Selic, IPCA, IGP-M e projecoes Focus (com cache no MySQL)
router.get("/taxas", async (req, res) => {
  try {
    const t = await buscarTaxasCompletas();
    const erros = Array.isArray(t.erros) ? [...t.erros] : [];
    const gravar = [];
    const push = (ind, info) => {
      if (info && info.valor != null) gravar.push([ind, info.valor, info.data]);
    };
    push("SELIC", t.selic_atual);
    push("SELIC_DIARIA", t.selic_diaria && { valor: t.selic_diaria.valor, data: t.selic_diaria.data });
    push("SELIC_ANUAL_CONV", t.selic_diaria && { valor: t.selic_diaria.convertida_anual, data: t.selic_diaria.data });
    push("META_SELIC", t.meta_selic);
    push("IPCA_12M", t.ipca_12m);
    push("IPCA_MENSAL", t.ipca_mensal);
    push("SELIC_PROJ", t.selic_proj);
    push("IPCA_PROJ", t.ipca_proj);
    push("IGPM_PROJ", t.igpm_proj);

    let tabela_taxas = [];
    try {
      for (const [ind, val, data] of gravar) {
        let dt = null;
        if (data) {
          const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data);
          dt = m ? `${m[3]}-${m[2]}-${m[1]}` : String(data).slice(0, 10);
        }
        await pool.query(
          `INSERT INTO taxas (indicador, valor, data_referencia, atualizado_em)
           VALUES (?, ?, ?, NOW())
           ON DUPLICATE KEY UPDATE valor = VALUES(valor), atualizado_em = NOW()`,
          [ind, val, dt]
        );
      }
      tabela_taxas = await buscarUltimasTaxasDoBanco();
    } catch (dbErr) {
      erros.push(`Falha ao gravar/ler tabela taxas no MySQL: ${dbErr.message}`);
    }

    res.json({ ...t, erros, tabela_taxas });
  } catch (e) {
    let tabela_taxas = [];
    try {
      tabela_taxas = await buscarUltimasTaxasDoBanco();
    } catch {
      tabela_taxas = [];
    }
    res.status(502).json({
      erro: `Falha ao consultar Banco Central: ${e.message}`,
      erros: Array.isArray(e.erros) && e.erros.length ? e.erros : [e.message],
      tabela_taxas,
    });
  }
});

// POST /api/simular
// body: { aporteInicial, aporteMensal, anos, taxaAnual, tituloId? }
router.post("/simular", async (req, res) => {
  const aporteInicial = Number(req.body.aporteInicial || 0);
  const aporteMensal = Number(req.body.aporteMensal || 0);
  const anos = Math.min(Number(req.body.anos || 10), 50);
  let taxaAnual = Number(req.body.taxaAnual || 0);
  let tituloNome = req.body.tituloNome || null;

  if (req.body.tituloId) {
    const [rows] = await pool.query("SELECT * FROM titulos WHERE id = ?", [
      req.body.tituloId,
    ]);
    if (rows.length) {
      tituloNome = rows[0].nome;
      if (!taxaAnual) taxaAnual = rows[0].taxa_rendimento;
    }
  }
  if (!(taxaAnual > 0)) {
    return res.status(400).json({ erro: "Informe a taxa anual ou selecione um titulo." });
  }

  // Taxas de referencia: consulta BCB; se falhar, usa cache do MySQL
  let taxas = {
    ipcaProj: 4.5, selicAtual: null, selicDiariaBase: null,
    selicAnualConvertida: null, metaSelic: null, selicProj: null, igpmProj: null,
  };
  try {
    const t = await buscarTaxasCompletas();
    taxas = {
      ipcaProj: (t.ipca_proj && t.ipca_proj.valor) ?? taxas.ipcaProj,
      selicAtual: t.selic_atual && t.selic_atual.valor,
      selicDiariaBase: t.selic_diaria && t.selic_diaria.valor,
      selicAnualConvertida: t.selic_diaria && t.selic_diaria.convertida_anual,
      metaSelic: t.meta_selic && t.meta_selic.valor,
      selicProj: t.selic_proj && t.selic_proj.valor,
      igpmProj: t.igpm_proj && t.igpm_proj.valor,
    };
  } catch {
    const [rows] = await pool.query(
      `SELECT indicador, valor FROM taxas
       WHERE (indicador, data_referencia) IN (
         SELECT indicador, MAX(data_referencia) FROM taxas GROUP BY indicador
       )`
    );
    for (const r of rows) {
      if (r.indicador === "IPCA_PROJ") taxas.ipcaProj = r.valor;
      if (r.indicador === "SELIC") taxas.selicAtual = r.valor;
      if (r.indicador === "SELIC_DIARIA") taxas.selicDiariaBase = r.valor;
      if (r.indicador === "SELIC_ANUAL_CONV") taxas.selicAnualConvertida = r.valor;
      if (r.indicador === "META_SELIC") taxas.metaSelic = r.valor;
      if (r.indicador === "SELIC_PROJ") taxas.selicProj = r.valor;
      if (r.indicador === "IGPM_PROJ") taxas.igpmProj = r.valor;
    }
  }

  const resultado = simularCompleto({ aporteInicial, aporteMensal, anos, taxaAnual, taxas });

  await pool.query(
    `INSERT INTO simulacoes
       (titulo_nome, taxa_anual, aporte_inicial, aporte_mensal, anos, meses,
        montante, total_investido, ganho_nominal, montante_real, ganho_real,
        ipca_proj, selic_proj, igpm_proj)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      tituloNome, taxaAnual, aporteInicial, aporteMensal, anos, resultado.nominal.meses,
      resultado.nominal.montante, resultado.nominal.totalInvestido,
      resultado.nominal.ganhoNominal, resultado.real.montanteReal,
      resultado.real.ganhoReal, taxas.ipcaProj, taxas.selicProj, taxas.igpmProj,
    ]
  );

  res.json({ titulo: tituloNome, ...resultado });
});

// GET /api/simulacoes - historico
router.get("/simulacoes", async (req, res) => {
  const [rows] = await pool.query(
    "SELECT * FROM simulacoes ORDER BY criado_em DESC LIMIT 20"
  );
  res.json(rows);
});

module.exports = router;
