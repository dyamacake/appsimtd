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

document.getElementById("btnAtualizar").addEventListener("click", async () => {
  const res = await fetch("/api/titulos/atualizar", { method: "POST" });
  const json = await res.json();
  if (json.erro) return alert(json.erro);
  alert(`${json.importados} titulos importados/atualizados.`);
  carregarTitulos();
});

// Importacao alternativa por arquivo (quando o site bloqueia a requisicao direta)
document.getElementById("arquivoTitulos").addEventListener("change", async (e) => {
  const arquivo = e.target.files[0];
  if (!arquivo) return;
  try {
    const texto = await arquivo.text();
    const json = JSON.parse(texto);
    const res = await fetch("/api/titulos/importar", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(json),
    });
    const resp = await res.json();
    if (resp.erro) return alert(resp.erro);
    alert(`${resp.importados} titulos importados do arquivo.`);
    carregarTitulos();
  } catch (err) {
    alert("Arquivo invalido: " + err.message);
  } finally {
    e.target.value = "";
  }
});

document.getElementById("btnTaxas").addEventListener("click", async () => {
  const res = await fetch("/api/taxas");
  const json = await res.json();
  if (json.erro) return alert(json.erro);
  const div = document.getElementById("taxas");
  const item = (nome, valor, data, extra = "") => `
    <div class="taxa-item">
      <div class="nome">${nome}</div>
      <div class="valor">${valor}</div>
      <div class="data">${data || ""} ${extra}</div>
    </div>`;
  const info = (o) => (o ? { valor: o.valor, data: o.data, fonte: o.fonte } : null);
  div.innerHTML =
    item("Selic diaria (SGS 1178)", fmtTaxa(json.selic_diaria && json.selic_diaria.valor) + " a.d.", json.selic_diaria && json.selic_diaria.data) +
    item("Selic convertida p/ ano", fmtTaxa(json.selic_diaria && json.selic_diaria.convertida_anual) + " a.a.", json.selic_diaria && json.selic_diaria.data, "(base 252 du)") +
    item("Selic acum. mes (SGS 11)", json.selic_atual ? fmtTaxa(json.selic_atual.valor) + " a.a." : "-", json.selic_atual && json.selic_atual.data) +
    item("Meta Selic (SGS 432)", json.meta_selic ? fmtTaxa(json.meta_selic.valor) : "-", json.meta_selic && json.meta_selic.data) +
    item("IPCA acum. 12 meses (SGS 4390)", json.ipca_12m ? fmtTaxa(json.ipca_12m.valor) : "-", json.ipca_12m && json.ipca_12m.data) +
    item("IPCA mensal (SGS 433)", json.ipca_mensal ? fmtTaxa(json.ipca_mensal.valor) : "-", json.ipca_mensal && json.ipca_mensal.data) +
    item("IPCA projetado (Focus)", json.ipca_proj ? fmtTaxa(json.ipca_proj.valor) : "-", json.ipca_proj && json.ipca_proj.data, json.ipca_proj ? `(${json.ipca_proj.fonte})` : "") +
    item("Selic projetada (Focus)", json.selic_proj ? fmtTaxa(json.selic_proj.valor) : "-", json.selic_proj && json.selic_proj.data, json.selic_proj ? `(${json.selic_proj.fonte})` : "") +
    item("IGP-M projetado (Focus)", json.igpm_proj ? fmtTaxa(json.igpm_proj.valor) : "-", json.igpm_proj && json.igpm_proj.data, json.igpm_proj ? `(${json.igpm_proj.fonte})` : "");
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

carregarTitulos();
