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

const LAYOUT_ESPERADO_IMPORTACAO = {
  formato: "JSON",
  chaves_raiz_aceitas: ["ListaTitulos", "listaTitulos"],
  campos_item: {
    "Nome do Titulo": { alternativo: "nome", tipo: "string", obrigatorio: true },
    Vencimento: { tipo: "string|number", formatos: ["dd/mm/aaaa", "aaaa-mm-dd", "/Date(ms)/"], obrigatorio: false },
    "Taxa de Rendimento (x%/a.a)": { tipo: "string", exemplo: "IPCA + 6,25%", obrigatorio: false },
    "Preco Unitario (R$)": { tipo: "string|number", exemplo: "R$ 3.854,76", obrigatorio: false },
  },
  destino_tabela: "titulos",
  campos_destino: ["nome", "vencimento", "taxa_rendimento", "preco_unitario", "taxa_tipo"],
};

function decodificarTexto(buf) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("iso-8859-1").decode(buf);
  }
}

function tipoValor(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

/**
 * Inspeciona o layout efetivamente recebido e compara com LAYOUT_ESPERADO_IMPORTACAO.
 */
function inspecionarLayoutRecebido(payload, conteudoBruto = null) {
  const tamanhoBytes = conteudoBruto != null ? Buffer.byteLength(String(conteudoBruto), "utf8") : null;

  if (!payload || typeof payload !== "object") {
    const amostra = String(conteudoBruto || "").trimStart();
    const pareceHtml = /^<!doctype|^<html|^<head|^<body/i.test(amostra);
    return {
      formato: pareceHtml ? "HTML" : "TEXTO_NAO_JSON",
      tamanho_bytes: tamanhoBytes,
      chaves_raiz: [],
      chave_lista_encontrada: null,
      qtd_itens_brutos: 0,
      campos_itens: {},
      campos_faltantes: Object.keys(LAYOUT_ESPERADO_IMPORTACAO.campos_item),
      campos_extras: [],
      compativel: false,
    };
  }

  const ehArray = Array.isArray(payload);
  const chavesRaiz = ehArray ? ["<array_raiz>"] : Object.keys(payload);
  let chaveLista = null;
  if (!ehArray) {
    if (Array.isArray(payload.ListaTitulos)) chaveLista = "ListaTitulos";
    else if (Array.isArray(payload.listaTitulos)) chaveLista = "listaTitulos";
  }

  const lista = chaveLista ? payload[chaveLista] : [];
  const camposItens = {};
  for (const item of lista) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    for (const [k, v] of Object.entries(item)) {
      if (!camposItens[k]) camposItens[k] = new Set();
      camposItens[k].add(tipoValor(v));
    }
  }

  const camposDetectados = Object.fromEntries(
    Object.entries(camposItens).map(([k, tipos]) => [k, [...tipos]])
  );
  const nomesCampos = Object.keys(camposDetectados);

  const camposEsperados = Object.keys(LAYOUT_ESPERADO_IMPORTACAO.campos_item);
  const camposFaltantes = camposEsperados.filter((campo) => {
    if (nomesCampos.includes(campo)) return false;
    const alt = LAYOUT_ESPERADO_IMPORTACAO.campos_item[campo].alternativo;
    return !(alt && nomesCampos.includes(alt));
  });

  const aceitos = new Set(camposEsperados);
  for (const cfg of Object.values(LAYOUT_ESPERADO_IMPORTACAO.campos_item)) {
    if (cfg.alternativo) aceitos.add(cfg.alternativo);
  }
  const camposExtras = nomesCampos.filter((c) => !aceitos.has(c));

  const temNome = nomesCampos.includes("Nome do Titulo") || nomesCampos.includes("nome");
  const compativel = Boolean(chaveLista && lista.length > 0 && temNome);

  return {
    formato: "JSON",
    tamanho_bytes: tamanhoBytes,
    chaves_raiz: chavesRaiz,
    chave_lista_encontrada: chaveLista,
    qtd_itens_brutos: lista.length,
    campos_itens: camposDetectados,
    campos_faltantes: camposFaltantes,
    campos_extras: camposExtras,
    compativel,
  };
}

// Converte o objeto JSON do Tesouro (campo ListaTitulos) em linhas normalizadas e contabiliza ignorados
function parseListaTitulosDetalhado(json) {
  const lista = (json && (json.ListaTitulos || json.listaTitulos)) || [];
  if (!Array.isArray(lista)) {
    return { titulos: [], qtdRecebidos: 0, qtdIgnorados: 0 };
  }
  const normalizados = lista.map((t) => {
    const nome = t && (t["Nome do Titulo"] || t.nome);
    return {
      nome,
      vencimento: parseDataBR(t && t.Vencimento),
      taxa_rendimento: parseTaxa(t && t["Taxa de Rendimento (x%/a.a)"]),
      preco_unitario: parsePreco(t && t["Preco Unitario (R$)"]),
      taxa_tipo: tipoTitulo(nome),
    };
  });
  const titulos = normalizados.filter((t) => t.nome);
  return {
    titulos,
    qtdRecebidos: lista.length,
    qtdIgnorados: lista.length - titulos.length,
  };
}

// Converte o objeto JSON do Tesouro (campo ListaTitulos) em linhas normalizadas
function parseListaTitulos(json) {
  return parseListaTitulosDetalhado(json).titulos;
}

function criarErroImportacao(mensagem, detalhes) {
  const err = new Error(mensagem);
  err.detalhesImportacao = detalhes;
  return err;
}

async function buscarTitulosTD() {
  let res;
  try {
    res = await fetch(TD_URL, { headers: HEADERS });
  } catch (e) {
    throw criarErroImportacao(`Tesouro Direto inalcancavel: ${e.message}`, {
      httpStatus: null,
      conteudoBruto: null,
      layoutRecebido: null,
      qtdRecebidos: 0,
      qtdIgnorados: 0,
    });
  }

  const buf = await res.arrayBuffer();
  const conteudoBruto = decodificarTexto(buf);
  let json = null;
  try {
    json = JSON.parse(conteudoBruto);
  } catch {
    json = null;
  }
  const layoutRecebido = inspecionarLayoutRecebido(json, conteudoBruto);

  if (!res.ok) {
    throw criarErroImportacao(
      `Tesouro Direto retornou HTTP ${res.status}. ` +
      `O site provavelmente bloqueou a requisicao automatica (protecao Cloudflare). ` +
      `Alternativa: abra https://www.tesourodireto.com.br/json/precotaxatesourodireto.json ` +
      `no navegador, salve o arquivo e use a opcao de importar arquivo na tela do app.`,
      {
        httpStatus: res.status,
        conteudoBruto,
        layoutRecebido,
        qtdRecebidos: 0,
        qtdIgnorados: 0,
      }
    );
  }

  if (!json) {
    throw criarErroImportacao("Resposta do Tesouro Direto nao e um JSON valido.", {
      httpStatus: res.status,
      conteudoBruto,
      layoutRecebido,
      qtdRecebidos: 0,
      qtdIgnorados: 0,
    });
  }

  const { titulos, qtdRecebidos, qtdIgnorados } = parseListaTitulosDetalhado(json);
  return {
    titulos,
    conteudoBruto,
    layoutRecebido,
    httpStatus: res.status,
    qtdRecebidos,
    qtdIgnorados,
  };
}

module.exports = {
  LAYOUT_ESPERADO_IMPORTACAO,
  buscarTitulosTD,
  parseListaTitulos,
  parseListaTitulosDetalhado,
  inspecionarLayoutRecebido,
};
