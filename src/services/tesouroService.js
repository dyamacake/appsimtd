// Importa titulos e taxas do Tesouro Direto
// JSON oficial: https://www.tesourodireto.com.br/json/precotaxatesourodireto.json
// Nota: o site usa Cloudflare e pode bloquear requisicoes feitas fora do navegador
// (HTTP 403 por fingerprint TLS). Se isso ocorrer, use a importacao por arquivo:
// baixe o JSON no navegador e envie pelo campo de arquivo da tela.

const TD_URL = "https://www.tesourodireto.com.br/json/precotaxatesourodireto.json";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/javascript, */*; q=0.01",
  "Accept-Language": "pt-BR,pt;q=0.9",
  Referer: "https://www.tesourodireto.com.br/titulos/precos-e-taxas.htm",
  "Sec-Fetch-Dest": "empty",
  "Sec-Fetch-Mode": "cors",
  "Sec-Fetch-Site": "same-origin",
};

function parseDataBR(str) {
  // Aceita "01/01/2029", "/Date(1751502000000)/" ou "/Date(1751502000000+0000)/"
  if (!str) return null;
  if (typeof str === "number") return new Date(str).toISOString().slice(0, 10);
  const s = String(str).trim();

  const m1 = /^\/Date\((\d+)(?:[+-]\d+)?\)\/$/.exec(s);
  if (m1) {
    const d = new Date(Number(m1[1]));
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  }
  const m2 = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m2) return `${m2[3]}-${m2[2]}-${m2[1]}`;
  const m3 = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m3) return `${m3[1]}-${m3[2]}-${m3[3]}`;
  const t = Date.parse(s);
  return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

function parsePreco(str) {
  // "R$ 3.854,76" ou numero -> 3854.76
  if (str == null) return null;
  if (typeof str === "number") return str;
  const limpo = String(str).replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const v = parseFloat(limpo);
  return Number.isFinite(v) ? v : null;
}

function parseTaxa(str) {
  // "IPCA + 6,25%" / "Selic + 0,1668%" / "10,10%" -> 6.25 / 0.1668 / 10.1
  if (str == null) return null;
  const m = /([+-]?\d+[,.]?\d*)\s*%/.exec(String(str));
  if (!m) return null;
  return parseFloat(m[1].replace(",", "."));
}

function tipoTitulo(nome) {
  const n = (nome || "").toUpperCase();
  if (n.includes("IPCA")) return "IPCA";
  if (n.includes("SELIC")) return "SELIC";
  return "PRE";
}

// Converte o objeto JSON do Tesouro (campo ListaTitulos) em linhas normalizadas
function parseListaTitulos(json) {
  const lista = (json && (json.ListaTitulos || json.listaTitulos)) || [];
  return lista
    .map((t) => ({
      nome: t["Nome do Titulo"] || t.nome,
      vencimento: parseDataBR(t.Vencimento),
      taxa_rendimento: parseTaxa(t["Taxa de Rendimento (x%/a.a)"]),
      preco_unitario: parsePreco(t["Preco Unitario (R$)"]),
      taxa_tipo: tipoTitulo(t["Nome do Titulo"]),
    }))
    .filter((t) => t.nome); // ignora linhas malformadas
}

async function buscarTitulosTD() {
  let res;
  try {
    res = await fetch(TD_URL, { headers: HEADERS });
  } catch (e) {
    throw new Error(`Tesouro Direto inalcancavel: ${e.message}`);
  }
  if (!res.ok) {
    throw new Error(
      `Tesouro Direto retornou HTTP ${res.status}. ` +
      `O site provavelmente bloqueou a requisicao automatica (protecao Cloudflare). ` +
      `Alternativa: abra https://www.tesourodireto.com.br/json/precotaxatesourodireto.json ` +
      `no navegador, salve o arquivo e use a opcao de importar arquivo na tela do app.`
    );
  }

  // O arquivo pode vir em ISO-8859-1 ou UTF-8; tenta os dois
  const buf = await res.arrayBuffer();
  let texto;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    texto = new TextDecoder("iso-8859-1").decode(buf);
  }
  return parseListaTitulos(JSON.parse(texto));
}

module.exports = { buscarTitulosTD, parseListaTitulos };
