const fmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// Taxa (% a.a.): ate 4 casas decimais
const fmtTaxa = (v) =>
  v == null ? "-" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + "%";

// Preco unitario: ate 8 casas decimais
const fmtPreco = (v) =>
  v == null ? "-" : "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 8 });

// Vencimento vem como "AAAA-MM-DD" do banco; formata sem depender de Date (evita Invalid Date)
const fmtData = (iso) => {
  if (!iso) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso);
};

async function carregarTitulos() {
  const res = await fetch("/api/titulos");
  const titulos = await res.json();
  const tbody = document.querySelector("#tabelaTitulos tbody");
  const sel = document.getElementById("selTitulo");
  tbody.innerHTML = "";
  sel.innerHTML = '<option value="">-- selecione --</option>';
  for (const t of titulos) {
    tbody.insertAdjacentHTML("beforeend", `<tr>
      <td>${t.nome}</td>
      <td>${fmtData(t.vencimento)}</td>
      <td>${fmtTaxa(t.taxa_rendimento)}</td>
      <td>${fmtPreco(t.preco_unitario)}</td>
    </tr>`);
    sel.insertAdjacentHTML("beforeend",
      `<option value="${t.id}" data-taxa="${t.taxa_rendimento ?? ""}">${t.nome}</option>`);
  }
  if (!titulos.length) {
    tbody.innerHTML = '<tr><td colspan="4">Nenhum titulo importado. Clique em "Importar titulos do Tesouro Direto" ou use o arquivo JSON.</td></tr>';
  }
}

document.getElementById("selTitulo").addEventListener("change", (e) => {
  const opt = e.target.selectedOptions[0];
  const taxa = opt && opt.dataset.taxa;
  if (taxa) document.getElementById("taxaAnual").value = taxa;
});

const escHtml = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmtJson = (v) => {
  if (v == null) return "-";
  if (typeof v === "string") {
    try {
      return JSON.stringify(JSON.parse(v), null, 2);
    } catch {
      return v;
    }
  }
  return JSON.stringify(v, null, 2);
};

async function carregarLogsImportacao() {
  const tbody = document.querySelector("#tabelaLogs tbody");
  if (!tbody) return;
  try {
    const params = new URLSearchParams();
    const dataInicio = document.getElementById("filtroLogDataInicio")?.value || "";
    const dataFim = document.getElementById("filtroLogDataFim")?.value || "";
    const mensagemErro = document.getElementById("filtroLogErro")?.value.trim() || "";
    if (dataInicio) params.set("dataInicio", dataInicio);
    if (dataFim) params.set("dataFim", dataFim);
    if (mensagemErro) params.set("mensagemErro", mensagemErro);

    const qs = params.toString();
    const res = await fetch(qs ? `/api/titulos/logs?${qs}` : "/api/titulos/logs");
    const logs = await res.json();
    if (!res.ok) {
      tbody.innerHTML = `<tr><td colspan="9" class="negativo">${escHtml(logs.erro || "Erro ao consultar logs.")}</td></tr>`;
      return;
    }
    if (!Array.isArray(logs) || !logs.length) {
      tbody.innerHTML = '<tr><td colspan="9">Nenhum log encontrado para os filtros informados.</td></tr>';
      return;
    }
    tbody.innerHTML = logs.map((l) => {
      const cls = l.status === "SUCESSO" ? "badge-sucesso" : l.status === "PARCIAL" ? "badge-parcial" : "badge-erro";
      const compat = l.layout_compativel === 1 ? "Sim" : l.layout_compativel === 0 ? "Nao" : "-";
      const arquivo = l.nome_arquivo ? escHtml(l.nome_arquivo) : "-";
      const msgErro = l.mensagem_erro ? escHtml(l.mensagem_erro.slice(0, 80)) : "-";
      const dt = l.criado_em ? new Date(l.criado_em).toLocaleString("pt-BR") : "-";
      return `<tr>
        <td>#${l.id}</td>
        <td>${escHtml(dt)}</td>
        <td>${escHtml(l.origem)}</td>
        <td><span class="badge ${cls}">${escHtml(l.status)}</span></td>
        <td>${compat}</td>
        <td>${l.qtd_importados}/${l.qtd_recebidos}</td>
        <td>${arquivo}</td>
        <td title="${escHtml(l.mensagem_erro || "")}">${msgErro}</td>
        <td><button type="button" class="btn-sec btn-ver-log" data-id="${l.id}">Detalhes</button></td>
      </tr>`;
    }).join("");
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9">Erro ao carregar logs: ${escHtml(err.message)}</td></tr>`;
  }
}

async function verDetalheLog(id) {
  const div = document.getElementById("detalheLog");
  if (!div) return;
  div.hidden = false;
  div.innerHTML = "Carregando detalhe do log...";
  try {
    const res = await fetch(`/api/titulos/logs/${id}`);
    const log = await res.json();
    if (log.erro) {
      div.innerHTML = `<p class="negativo">${escHtml(log.erro)}</p>`;
      return;
    }
    div.innerHTML = `
      <div class="card-header">
        <strong>Log #${log.id} — ${escHtml(log.origem)} (${escHtml(log.acao)})</strong>
        <button type="button" class="btn-sec" id="btnFecharDetalheLog">Fechar</button>
      </div>
      <p><small>Status: <strong>${escHtml(log.status)}</strong> | HTTP: ${log.http_status ?? "-"} | Arquivo: ${escHtml(log.nome_arquivo || "-")} | Tamanho: ${log.tamanho_bytes ?? "-"} bytes | Duracao: ${log.duracao_ms ?? "-"} ms</small></p>
      ${log.mensagem_erro ? `<p class="negativo"><strong>Erro:</strong> ${escHtml(log.mensagem_erro)}</p>` : ""}
      <h3>Layout esperado</h3>
      <pre>${escHtml(fmtJson(log.layout_esperado))}</pre>
      <h3>Layout recebido (importacao)</h3>
      <pre>${escHtml(fmtJson(log.layout_recebido))}</pre>
      <h3>Dados normalizados / importados</h3>
      <pre>${escHtml(fmtJson(log.dados_importados))}</pre>
      <h3>Conteudo / valor bruto recebido</h3>
      <pre>${escHtml(log.conteudo_bruto ?? "-")}</pre>
    `;
    document.getElementById("btnFecharDetalheLog").addEventListener("click", () => {
      div.hidden = true;
    });
  } catch (err) {
    div.innerHTML = `<p class="negativo">Erro ao carregar detalhe: ${escHtml(err.message)}</p>`;
  }
}

document.getElementById("btnConsultaLog")?.addEventListener("click", () => {
  const painel = document.getElementById("painelLogs");
  if (painel) painel.open = true;
  document.getElementById("cardLogs")?.scrollIntoView({ behavior: "smooth" });
  carregarLogsImportacao();
});

document.getElementById("formFiltroLogs")?.addEventListener("submit", (e) => {
  e.preventDefault();
  carregarLogsImportacao();
});

document.getElementById("btnLimparFiltroLogs")?.addEventListener("click", () => {
  document.getElementById("filtroLogDataInicio").value = "";
  document.getElementById("filtroLogDataFim").value = "";
  document.getElementById("filtroLogErro").value = "";
  carregarLogsImportacao();
});

document.getElementById("btnAtualizarLogs")?.addEventListener("click", (e) => {
  e.preventDefault();
  document.getElementById("painelLogs").open = true;
  carregarLogsImportacao();
});

document.querySelector("#tabelaLogs tbody")?.addEventListener("click", (e) => {
  const btn = e.target.closest(".btn-ver-log");
  if (btn) verDetalheLog(btn.dataset.id);
});

document.getElementById("btnAtualizar").addEventListener("click", async () => {
  const btn = document.getElementById("btnAtualizar");
  btn.disabled = true;
  try {
    const res = await fetch("/api/titulos/atualizar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "CLICK_BTN_ATUALIZAR" }),
    });
    const json = await res.json();
    if (json.erro) return alert(json.erro);
    alert(`${json.importados} titulos importados/atualizados.`);
    carregarTitulos();
  } catch (err) {
    alert("Erro ao importar titulos: " + err.message);
  } finally {
    btn.disabled = false;
    carregarLogsImportacao();
  }
});

// Importacao alternativa por arquivo (quando o site bloqueia a requisicao direta)
document.getElementById("arquivoTitulos").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  try {
    const texto = await arquivo.text();
    const res = await fetch("/api/titulos/importar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        acao: "SELECIONAR_ARQUIVO_JSON",
        arquivo: { nome: arquivo.name, tamanho: arquivo.size, tipo: arquivo.type },
        conteudoBruto: texto,
      }),
    });
    const resp = await res.json();
    if (resp.erro) return alert(resp.erro);
    alert(`${resp.importados} titulos importados do arquivo.`);
    carregarTitulos();
  } catch (err) {
    alert("Erro ao enviar arquivo: " + err.message);
  } finally {
    e.target.value = "";
    carregarLogsImportacao();
  }
});

const NOMES_INDICADORES = {
  SELIC: "Selic acum. mes (SGS 11)",
  SELIC_DIARIA: "Selic diaria (SGS 1178)",
  SELIC_ANUAL_CONV: "Selic convertida p/ ano",
  META_SELIC: "Meta Selic (SGS 432)",
  IPCA_12M: "IPCA acum. 12 meses (SGS 4390)",
  IPCA_MENSAL: "IPCA mensal (SGS 433)",
  IPCA_PROJ: "IPCA projetado (Focus)",
  SELIC_PROJ: "Selic projetada (Focus)",
  IGPM_PROJ: "IGP-M projetado (Focus)",
};

function renderizarTaxasReferencia(json) {
  const div = document.getElementById("taxas");
  const tabelaWrap = document.getElementById("taxasTabelaWrap");
  const tbody = document.querySelector("#tabelaTaxas tbody");
  const erroDiv = document.getElementById("taxasErro");
  const statusDiv = document.getElementById("taxasStatus");

  const mapaTabela = new Map();
  for (const r of json.tabela_taxas || []) {
    mapaTabela.set(r.indicador, r);
  }
  const doBanco = (ind) => {
    const r = mapaTabela.get(ind);
    return r ? { valor: r.valor, data: fmtData(r.data_referencia), fonte: "cache MySQL" } : null;
  };

  const selicDiaria = json.selic_diaria || (mapaTabela.has("SELIC_DIARIA") || mapaTabela.has("SELIC_ANUAL_CONV") ? {
    valor: mapaTabela.get("SELIC_DIARIA")?.valor ?? null,
    convertida_anual: mapaTabela.get("SELIC_ANUAL_CONV")?.valor ?? null,
    data: fmtData(mapaTabela.get("SELIC_DIARIA")?.data_referencia || mapaTabela.get("SELIC_ANUAL_CONV")?.data_referencia),
  } : null);
  const selicAtual = json.selic_atual || doBanco("SELIC");
  const metaSelic = json.meta_selic || doBanco("META_SELIC");
  const ipca12m = json.ipca_12m || doBanco("IPCA_12M");
  const ipcaMensal = json.ipca_mensal || doBanco("IPCA_MENSAL");
  const ipcaProj = json.ipca_proj || doBanco("IPCA_PROJ");
  const selicProj = json.selic_proj || doBanco("SELIC_PROJ");
  const igpmProj = json.igpm_proj || doBanco("IGPM_PROJ");

  const item = (nome, valor, data, extra = "") => `
    <div class="taxa-item">
      <div class="nome">${escHtml(nome)}</div>
      <div class="valor">${escHtml(valor)}</div>
      <div class="data">${escHtml(data ? fmtData(data) : "")} ${escHtml(extra)}</div>
    </div>`;

  const fmtDataTaxa = (d) => (!d ? "" : /^\d{4}-\d{2}-\d{2}/.test(String(d)) ? fmtData(d) : String(d));
  const itemTaxa = (nome, valor, data, extra = "") => item(nome, valor, fmtDataTaxa(data), extra);

  const temDados = selicDiaria || selicAtual || metaSelic || ipca12m || ipcaMensal || ipcaProj || selicProj || igpmProj;
  if (temDados) {
    div.innerHTML =
      itemTaxa("Selic diaria (SGS 1178)", selicDiaria && selicDiaria.valor != null ? fmtTaxa(selicDiaria.valor) + " a.d." : "-", selicDiaria && selicDiaria.data) +
      itemTaxa("Selic convertida p/ ano", selicDiaria && selicDiaria.convertida_anual != null ? fmtTaxa(selicDiaria.convertida_anual) + " a.a." : "-", selicDiaria && selicDiaria.data, "(base 252 du)") +
      itemTaxa("Selic acum. mes (SGS 11)", selicAtual ? fmtTaxa(selicAtual.valor) + " a.a." : "-", selicAtual && selicAtual.data) +
      itemTaxa("Meta Selic (SGS 432)", metaSelic ? fmtTaxa(metaSelic.valor) : "-", metaSelic && metaSelic.data) +
      itemTaxa("IPCA acum. 12 meses (SGS 4390)", ipca12m ? fmtTaxa(ipca12m.valor) : "-", ipca12m && ipca12m.data) +
      itemTaxa("IPCA mensal (SGS 433)", ipcaMensal ? fmtTaxa(ipcaMensal.valor) : "-", ipcaMensal && ipcaMensal.data) +
      itemTaxa("IPCA projetado (Focus)", ipcaProj ? fmtTaxa(ipcaProj.valor) : "-", ipcaProj && ipcaProj.data, ipcaProj && ipcaProj.fonte ? `(${ipcaProj.fonte})` : "") +
      itemTaxa("Selic projetada (Focus)", selicProj ? fmtTaxa(selicProj.valor) : "-", selicProj && selicProj.data, selicProj && selicProj.fonte ? `(${selicProj.fonte})` : "") +
      itemTaxa("IGP-M projetado (Focus)", igpmProj ? fmtTaxa(igpmProj.valor) : "-", igpmProj && igpmProj.data, igpmProj && igpmProj.fonte ? `(${igpmProj.fonte})` : "");
  } else {
    div.innerHTML = "";
  }

  const linhas = json.tabela_taxas || [];
  if (linhas.length) {
    tbody.innerHTML = linhas.map((r) => {
      const suf = r.indicador === "SELIC_DIARIA" ? " a.d." : " a.a.";
      const dtAtu = r.atualizado_em ? new Date(r.atualizado_em).toLocaleString("pt-BR") : "-";
      const rotulo = NOMES_INDICADORES[r.indicador] ? `${r.indicador} — ${NOMES_INDICADORES[r.indicador]}` : r.indicador;
      return `<tr>
        <td>${escHtml(rotulo)}</td>
        <td>${escHtml(fmtTaxa(r.valor) + (r.indicador.startsWith("IPCA") || r.indicador.startsWith("IGPM") || r.indicador === "META_SELIC" ? "" : suf))}</td>
        <td>${escHtml(fmtData(r.data_referencia))}</td>
        <td>${escHtml(dtAtu)}</td>
      </tr>`;
    }).join("");
    tabelaWrap.hidden = false;
  } else {
    tbody.innerHTML = "";
    tabelaWrap.hidden = true;
  }

  const erros = [];
  if (json.erro) erros.push(json.erro);
  for (const e of json.erros || []) {
    if (!erros.includes(e)) erros.push(e);
  }

  if (statusDiv) {
    if (linhas.length && !json.erro) {
      statusDiv.textContent = `Tabela taxas atualizada (${linhas.length} indicadores).`;
      statusDiv.hidden = false;
    } else {
      statusDiv.hidden = true;
    }
  }

  if (erros.length) {
    erroDiv.innerHTML = `<strong>Erro(s) ao atualizar taxas:</strong><ul>${erros.map((e) => `<li>${escHtml(e)}</li>`).join("")}</ul>`;
    erroDiv.hidden = false;
  } else {
    erroDiv.innerHTML = "";
    erroDiv.hidden = true;
  }
}

async function carregarTaxasSalvas() {
  try {
    const res = await fetch("/api/taxas/salvas");
    const json = await res.json();
    if ((json.tabela_taxas && json.tabela_taxas.length) || json.erro) {
      renderizarTaxasReferencia(json);
      const statusDiv = document.getElementById("taxasStatus");
      if (statusDiv && !json.erro && json.tabela_taxas?.length) {
        statusDiv.textContent = `Taxas carregadas da tabela taxas (${json.tabela_taxas.length} indicadores).`;
        statusDiv.hidden = false;
      }
    }
  } catch {
    // silencio na carga inicial se o banco ainda nao responder
  }
}

document.getElementById("btnTaxas").addEventListener("click", async () => {
  const btn = document.getElementById("btnTaxas");
  const erroDiv = document.getElementById("taxasErro");
  btn.disabled = true;
  if (erroDiv) erroDiv.hidden = true;
  try {
    const res = await fetch("/api/taxas");
    const json = await res.json();
    renderizarTaxasReferencia(json);
  } catch (err) {
    renderizarTaxasReferencia({ erro: `Falha na requisicao: ${err.message}`, tabela_taxas: [] });
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("formSim").addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = {
    tituloId: document.getElementById("selTitulo").value || undefined,
    taxaAnual: Number(document.getElementById("taxaAnual").value || 0),
    aporteInicial: Number(document.getElementById("aporteInicial").value || 0),
    aporteMensal: Number(document.getElementById("aporteMensal").value || 0),
    anos: Number(document.getElementById("anos").value || 10),
  };
  const res = await fetch("/api/simular", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const json = await res.json();
  if (json.erro) return alert(json.erro);

  const n = json.nominal, r = json.real;
  const linha = (rotulo, valor, classe = "") =>
    `<div class="item"><div class="rotulo">${rotulo}</div><div class="numero ${classe}">${valor}</div></div>`;

  let comparativo = "";
  if (json.comparativo.length) {
    comparativo = "<h3>Comparativo com Selic, IPCA e IGP-M</h3>" +
      "<table><thead><tr><th>Cenario</th><th>Taxa anual</th><th>Montante</th><th>Diferenca p/ o titulo</th></tr></thead><tbody>" +
      json.comparativo.map((c) => `<tr>
        <td>${c.cenario}${c.taxa_obs ? `<br><small style="color:#777">${c.taxa_obs}</small>` : ""}</td>
        <td>${fmtTaxa(c.taxa_anual)}</td>
        <td>${fmt.format(c.montante)}</td>
        <td class="${c.diferenca_vs_titulo >= 0 ? "positivo" : "negativo"}">${fmt.format(c.diferenca_vs_titulo)}</td>
      </tr>`).join("") + "</tbody></table>";
  }

  document.getElementById("resultado").innerHTML = `
    ${json.titulo ? `<p><strong>Titulo:</strong> ${json.titulo}</p>` : ""}
    <div class="resumo">
      ${linha("Total investido", fmt.format(n.totalInvestido))}
      ${linha("Montante final (nominal)", fmt.format(n.montante))}
      ${linha("Ganho nominal", fmt.format(n.ganhoNominal), "positivo")}
      ${linha("Rendimento sobre investido", fmtTaxa(n.rendimentoPercent), "positivo")}
      ${linha("Montante em valores de hoje", fmt.format(r.montanteReal))}
      ${linha("Ganho real (descontado IPCA proj.)", fmt.format(r.ganhoReal), r.ganhoReal >= 0 ? "positivo" : "negativo")}
      ${linha("Taxa real estimada (a.a.)", fmtTaxa(r.taxaRealAnual), r.taxaRealAnual >= 0 ? "positivo" : "negativo")}
      ${linha("IPCA usado na projecao", fmtTaxa(r.ipcaProj))}
    </div>
    ${comparativo}`;
  document.getElementById("cardResultado").hidden = false;
  document.getElementById("cardResultado").scrollIntoView({ behavior: "smooth" });
});

carregarTaxasSalvas();
carregarTitulos();
carregarLogsImportacao();
