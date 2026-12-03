// Integracao com as APIs publicas do Banco Central do Brasil (SGS + OData Focus)
// SGS:   https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados/ultimos/{N}?formato=json
// Focus: https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/...

const SGS_BASE = "https://api.bcb.gov.br/dados/serie";
const FOCUS_BASE =
  "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais";

// Codigos SGS utilizados:
// 11   = Selic acumulada no mes, anualizada (% a.a.)
// 1178 = Taxa Selic diaria (% a.d.)
// 432  = Meta Selic definida pelo Copom (% a.a.)
// 433  = IPCA var. % mensal
// 4390 = IPCA acumulado em 12 meses (%)
async function ultimoValorSGS(codigo, n = 1) {
  const url = `${SGS_BASE}/bcdata.sgs.${codigo}/dados/ultimos/${n}?formato=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SGS ${codigo}: HTTP ${res.status}`);
  const dados = await res.json();
  if (!dados.length) throw new Error(`SGS ${codigo}: sem dados`);
  return dados.map((d) => ({ data: d.data, valor: parseFloat(d.valor) }));
}

async function projecaoFocus(indicador) {
  // Media mediana das expectativas de mercado para o ano corrente
  const ano = new Date().getFullYear();
  const filtro = encodeURIComponent(
    `Indicador eq '${indicador}' and DataReferencia eq '${ano}'`
  );
  const url = `${FOCUS_BASE}?$filter=${filtro}&$top=1&$orderby=Data desc&$format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Focus ${indicador}: HTTP ${res.status}`);
  const json = await res.json();
  const item = json.value && json.value[0];
  if (!item) throw new Error(`Focus ${indicador}: sem dados para ${ano}`);
  return { data: item.Data, valor: parseFloat(item.Mediana) };
}

// Tenta a projecao Focus; se falhar, cai no ultimo valor historico do SGS
async function taxaComFallback(codigoSGS, indicadorFocus) {
  try {
    const f = await projecaoFocus(indicadorFocus);
    return { valor: f.valor, fonte: "Focus", data: f.data };
  } catch (e) {
    const s = await ultimoValorSGS(codigoSGS, 1);
    return { valor: s[0].valor, fonte: "SGS", data: s[0].data };
  }
}

// Converte taxa diaria (% a.d.) em taxa equivalente anual (% a.a.), base 252 uteis
function diarioParaAnual(taxaDiariaPercent) {
  return (Math.pow(1 + taxaDiariaPercent / 100, 252) - 1) * 100;
}

async function buscarTaxasCompletas() {
  const [
    selicAtual, selicDiaria, metaSelic, ipca12m, ipcaMensal,
    selicProj, ipcaProj, igpmProj,
  ] = await Promise.all([
    ultimoValorSGS(11, 1),
    ultimoValorSGS(1178, 1),
    ultimoValorSGS(432, 1),
    ultimoValorSGS(4390, 1),
    ultimoValorSGS(433, 1),
    taxaComFallback(11, "Selic"),
    taxaComFallback(4390, "IPCA"),
    taxaComFallback(189, "IGP-M"),
  ]);

  const baseSelicDiaria = selicDiaria[0].valor;

  return {
    selic_atual: { valor: selicAtual[0].valor, data: selicAtual[0].data },
    selic_diaria: {
      valor: baseSelicDiaria,
      convertida_anual: diarioParaAnual(baseSelicDiaria),
      data: selicDiaria[0].data,
    },
    meta_selic: { valor: metaSelic[0].valor, data: metaSelic[0].data },
    ipca_12m: { valor: ipca12m[0].valor, data: ipca12m[0].data },
    ipca_mensal: { valor: ipcaMensal[0].valor, data: ipcaMensal[0].data },
    selic_proj: selicProj,
    ipca_proj: ipcaProj,
    igpm_proj: igpmProj,
  };
}

module.exports = { buscarTaxasCompletas, ultimoValorSGS, diarioParaAnual };
