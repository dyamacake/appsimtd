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
// 189  = IGP-M var. % mensal (fallback do IGP-M projetado)

async function fetchJSON(url) {
  // A API do BCB as vezes responde 304 em requisicoes repetidas;
  // desativa cache e tenta ate 3 vezes antes de desistir.
  let ultimoErro = null;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const res = await fetch(url, {
        headers: {
          "Cache-Control": "no-store",
          Pragma: "no-cache",
          Accept: "application/json",
        },
      });
      if (res.ok) return await res.json();
      ultimoErro = new Error(`HTTP ${res.status}`);
      if (res.status !== 304 && res.status !== 429) break; // erro definitivo
    } catch (e) {
      ultimoErro = e;
    }
  }
  throw ultimoErro || new Error("falha desconhecida");
}

async function ultimoValorSGS(codigo, n = 1) {
  const url = `${SGS_BASE}/bcdata.sgs.${codigo}/dados/ultimos/${n}?formato=json`;
  const dados = await fetchJSON(url);
  if (!Array.isArray(dados) || !dados.length) {
    throw new Error(`SGS ${codigo}: sem dados`);
  }
  return dados.map((d) => ({ data: d.data, valor: parseFloat(d.valor) }));
}

async function projecaoFocus(indicador) {
  // Media mediana das expectativas de mercado para o ano corrente
  const ano = new Date().getFullYear();
  const filtro = encodeURIComponent(
    `Indicador eq '${indicador}' and DataReferencia eq '${ano}'`
  );
  const url = `${FOCUS_BASE}?$filter=${filtro}&$top=1&$orderby=Data desc&$format=json`;
  const json = await fetchJSON(url);
  const item = json && json.value && json.value[0];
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

// Executa e retorna null em vez de propagar erro (isolamento por serie)
async function tentar(promessa) {
  try {
    return await promessa;
  } catch {
    return null;
  }
}

async function buscarTaxasCompletas() {
  const [
    selicAtual, selicDiaria, metaSelic, ipca12m, ipcaMensal,
    selicProj, ipcaProj, igpmProj,
  ] = await Promise.all([
    tentar(ultimoValorSGS(11, 1)),
    tentar(ultimoValorSGS(1178, 1)),
    tentar(ultimoValorSGS(432, 1)),
    tentar(ultimoValorSGS(4390, 1)),
    tentar(ultimoValorSGS(433, 1)),
    tentar(taxaComFallback(11, "Selic")),
    tentar(taxaComFallback(4390, "IPCA")),
    tentar(taxaComFallback(189, "IGP-M")),
  ]);

  const falhas = [selicAtual, selicDiaria, metaSelic, ipca12m, ipcaMensal, selicProj, ipcaProj, igpmProj]
    .filter((r) => r === null).length;
  if (falhas === 8) {
    throw new Error("nenhuma serie do Banco Central respondeu");
  }

  // Selic convertida: usa a diaria (1178); se indisponivel ou absurda (>= 1% a.d.), usa a serie 11
  let selicDiariaInfo = null;
  const diariaOK = selicDiaria && selicDiaria[0].valor > 0 && selicDiaria[0].valor < 1;
  if (diariaOK) {
    selicDiariaInfo = {
      valor: selicDiaria[0].valor,
      convertida_anual: diarioParaAnual(selicDiaria[0].valor),
      data: selicDiaria[0].data,
    };
  } else if (selicAtual) {
    selicDiariaInfo = {
      valor: null,
      convertida_anual: selicAtual[0].valor,
      data: selicAtual[0].data,
    };
  }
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

// Executa e retorna null em vez de propagar erro (isolamento por serie)
async function tentar(promessa) {
  try {
    return await promessa;
  } catch {
    return null;
  }
}

async function buscarTaxasCompletas() {
  const [
    selicAtual, selicDiaria, metaSelic, ipca12m, ipcaMensal,
    selicProj, ipcaProj, igpmProj,
  ] = await Promise.all([
    tentar(ultimoValorSGS(11, 1)),
    tentar(ultimoValorSGS(1178, 1)),
    tentar(ultimoValorSGS(432, 1)),
    tentar(ultimoValorSGS(4390, 1)),
    tentar(ultimoValorSGS(433, 1)),
    tentar(taxaComFallback(11, "Selic")),
    tentar(taxaComFallback(4390, "IPCA")),
    tentar(taxaComFallback(189, "IGP-M")),
  ]);

  const falhas = [selicAtual, selicDiaria, metaSelic, ipca12m, ipcaMensal, selicProj, ipcaProj, igpmProj]
    .filter((r) => r === null).length;
  if (falhas === 8) {
    throw new Error("nenhuma serie do Banco Central respondeu");
  }

  // Selic convertida: usa a diaria (1178); se indisponivel, usa a serie 11
  let selicDiariaInfo = null;
  if (selicDiaria) {
    selicDiariaInfo = {
      valor: selicDiaria[0].valor,
      convertida_anual: diarioParaAnual(selicDiaria[0].valor),
      data: selicDiaria[0].data,
    };
  } else if (selicAtual) {
    selicDiariaInfo = {
      valor: null,
      convertida_anual: selicAtual[0].valor,
      data: selicAtual[0].data,
    };
  }

  return {
    selic_atual: selicAtual ? { valor: selicAtual[0].valor, data: selicAtual[0].data } : null,
    selic_diaria: selicDiariaInfo,
    meta_selic: metaSelic ? { valor: metaSelic[0].valor, data: metaSelic[0].data } : null,
    ipca_12m: ipca12m ? { valor: ipca12m[0].valor, data: ipca12m[0].data } : null,
    ipca_mensal: ipcaMensal ? { valor: ipcaMensal[0].valor, data: ipcaMensal[0].data } : null,
    selic_proj: selicProj,
    ipca_proj: ipcaProj,
    igpm_proj: igpmProj,
  };
}

module.exports = { buscarTaxasCompletas, ultimoValorSGS, diarioParaAnual };
