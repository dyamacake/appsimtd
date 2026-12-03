const express = require("express");
const pool = require("../db");
const { buscarTitulosTD } = require("../services/tesouroService");
const { buscarTaxasCompletas } = require("../services/bcbService");
const { simularCompleto } = require("../services/simuladorService");

const router = express.Router();

// GET /api/titulos - titulos gravados no MySQL
router.get("/titulos", async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, nome, vencimento, taxa_rendimento, preco_unitario, taxa_tipo, atualizado_em
     FROM titulos ORDER BY vencimento`
  );
  res.json(rows);
});

// POST /api/titulos/atualizar - importa taxas do Tesouro Direto e grava no MySQL
router.post("/titulos/atualizar", async (req, res) => {
  try {
    const titulos = await buscarTitulosTD();
    for (const t of titulos) {
      await pool.query(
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
    res.json({ importados: titulos.length, titulos });
  } catch (e) {
    res.status(502).json({ erro: `Falha ao importar do Tesouro Direto: ${e.message}` });
  }
});

// GET /api/taxas - Selic, Meta Selic, IPCA, IGP-M e projecoes Focus (com cache no MySQL)
router.get("/taxas", async (req, res) => {
  try {
    const t = await buscarTaxasCompletas();
    const gravar = [
      ["SELIC", t.selic_atual.valor, t.selic_atual.data],
      ["SELIC_DIARIA", t.selic_diaria.valor, t.selic_diaria.data],
      ["SELIC_ANUAL_CONV", t.selic_diaria.convertida_anual, t.selic_diaria.data],
      ["META_SELIC", t.meta_selic.valor, t.meta_selic.data],
      ["IPCA_12M", t.ipca_12m.valor, t.ipca_12m.data],
      ["IPCA_MENSAL", t.ipca_mensal.valor, t.ipca_mensal.data],
      ["SELIC_PROJ", t.selic_proj.valor, t.selic_proj.data],
      ["IPCA_PROJ", t.ipca_proj.valor, t.ipca_proj.data],
      ["IGPM_PROJ", t.igpm_proj.valor, t.igpm_proj.data],
    ];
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
    res.json(t);
  } catch (e) {
    res.status(502).json({ erro: `Falha ao consultar Banco Central: ${e.message}` });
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
      ipcaProj: t.ipca_proj.valor,
      selicAtual: t.selic_atual.valor,
      selicDiariaBase: t.selic_diaria.valor,
      selicAnualConvertida: t.selic_diaria.convertida_anual,
      metaSelic: t.meta_selic.valor,
      selicProj: t.selic_proj.valor,
      igpmProj: t.igpm_proj.valor,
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
