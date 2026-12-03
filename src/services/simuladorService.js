// Motor de simulacao: juros compostos com aporte inicial + aportes mensais
// Taxas em % ao ano; converte para taxa equivalente mensal.

function taxaMensalEquivalente(taxaAnualPercent) {
  return Math.pow(1 + taxaAnualPercent / 100, 1 / 12) - 1;
}

// Aportes no fim de cada mes (pgto postecipado)
function projetar({ aporteInicial, aporteMensal, taxaAnual, anos }) {
  const meses = Math.round(anos * 12);
  const i = taxaMensalEquivalente(taxaAnual);
  const fator = Math.pow(1 + i, meses);

  const montanteInicial = aporteInicial * fator;
  const montanteMensal =
    aporteMensal > 0 && i > 0
      ? aporteMensal * ((fator - 1) / i)
      : aporteMensal * meses;

  const montante = montanteInicial + montanteMensal;
  const totalInvestido = aporteInicial + aporteMensal * meses;
  const ganhoNominal = montante - totalInvestido;

  return {
    meses,
    taxaMensal: i * 100,
    montante,
    totalInvestido,
    ganhoNominal,
    rendimentoPercent:
      totalInvestido > 0 ? (ganhoNominal / totalInvestido) * 100 : 0,
  };
}

// Desconta a inflacao projetada: traz o montante a valores de hoje
function valorReal(montanteNominal, ipcaProjAnual, anos) {
  const deflator = Math.pow(1 + ipcaProjAnual / 100, anos);
  const montanteReal = montanteNominal / deflator;
  return { montanteReal, deflator };
}

// Comparativo: Selic (atual convertida p/ ano, meta, projetada) + IPCA e IGP-M projetados
// IPCA/IGPM sao indices de inflacao: rendem "poder de compra constante" (ganho real ~0)
function comparar(sim, taxas) {
  const cenarios = [];
  const definir = (rotulo, taxa, obs = "") => {
    if (taxa == null || !(taxa > 0)) return;
    const p = projetar({
      aporteInicial: sim.aporteInicial,
      aporteMensal: sim.aporteMensal,
      taxaAnual: taxa,
      anos: sim.anos,
    });
    cenarios.push({
      cenario: rotulo,
      taxa_anual: taxa,
      taxa_obs: obs,
      montante: p.montante,
      ganho_nominal: p.ganhoNominal,
      diferenca_vs_titulo: sim.montante - p.montante,
    });
  };

  // Selic atual: serie 1178 vem % a.d.; converte p/ anual (base 252 uteis)
  if (taxas.selicAnualConvertida != null) {
    definir(
      "Selic atual (convertida p/ ano)",
      taxas.selicAnualConvertida,
      `base diaria ${taxas.selicDiariaBase}% a.d. -> anual`
    );
  } else if (taxas.selicAtual != null) {
    definir("Selic atual", taxas.selicAtual);
  }

  definir("Meta Selic", taxas.metaSelic);
  definir("Selic projetada (Focus)", taxas.selicProj);
  definir("IPCA projetado (Focus)", taxas.ipcaProj, "rende poder de compra");
  definir("IGP-M projetado (Focus)", taxas.igpmProj, "rende poder de compra");

  return cenarios;
}

// Taxa real anual: (1+nominal)/(1+inflacao) - 1
function taxaRealAnual(taxaNominalAnual, inflacaoAnual) {
  return (
    ((1 + taxaNominalAnual / 100) / (1 + inflacaoAnual / 100) - 1) * 100
  );
}

function simularCompleto({ aporteInicial, aporteMensal, anos, taxaAnual, taxas }) {
  const sim = projetar({ aporteInicial, aporteMensal, taxaAnual, anos });
  const real = valorReal(sim.montante, taxas.ipcaProj ?? 0, anos);
  return {
    entrada: { aporteInicial, aporteMensal, anos, taxaAnual },
    nominal: sim,
    real: {
      ...real,
      ganhoReal: real.montanteReal - sim.totalInvestido,
      taxaRealAnual: taxaRealAnual(taxaAnual, taxas.ipcaProj ?? 0),
      ipcaProj: taxas.ipcaProj,
    },
    comparativo: comparar(
      { aporteInicial, aporteMensal, anos, montante: sim.montante },
      taxas
    ),
  };
}

module.exports = { simularCompleto, projetar, taxaRealAnual };
