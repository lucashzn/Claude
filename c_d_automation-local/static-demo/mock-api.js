// Simulated API for the standalone demo HTML. Runs entirely in the browser: intercepts the
// frontend's fetch() calls to the API and answers them from invented, in-memory data that
// follows the real API's response formats and rules (permissions per role, scoring weights
// 40/25/20/15 and tier cut-offs 80/60/40, background jobs that progress over time).
// State lives in sessionStorage: it survives a reload and resets when the tab is closed.
(function () {
  "use strict";
  // Sandboxed viewers (e.g. a claude.ai artifact) may block sessionStorage; the app needs it to
  // keep the demo login, so fall back to an in-memory store.
  try { sessionStorage.setItem("cda-teste", "1"); sessionStorage.removeItem("cda-teste"); }
  catch (e) {
    var mem = {};
    var loja = { getItem: function (k) { return k in mem ? mem[k] : null; }, setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; }, clear: function () { mem = {}; }, key: function (i) { return Object.keys(mem)[i] || null; },
      get length() { return Object.keys(mem).length; } };
    try { Object.defineProperty(window, "sessionStorage", { value: loja, configurable: true }); } catch (e2) { /* nothing else to do */ }
  }
  var API = "http://localhost:8000";
  var CHAVE_ESTADO = "cda-demo-estado-v1";
  var ORG_NOME = "Distribuidora Horizonte";

  // ---------- helpers ----------
  var seed = 20261207;
  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function int(a, b) { return a + Math.floor(rnd() * (b - a + 1)); }
  var contador = 0;
  function uid() { contador++; var h = (contador + 0x1000).toString(16); return "de30" + "0000-0000-4000-8000-" + ("000000000000" + h).slice(-12); }
  function iso(ms) { return new Date(ms).toISOString(); }
  function agora() { return Date.now(); }
  function slug(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ""); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var DIA = 86400000, HORA = 3600000, MIN = 60000;

  // ---------- fixed catalog ----------
  var USUARIOS = [
    { id: "de300000-0000-4000-8000-00000000a001", nome: "Ana Lima", email: "ana.coordenadora@demo.local", papel: "coordenador" },
    { id: "de300000-0000-4000-8000-00000000a002", nome: "Bruno Souza", email: "bruno.vendedor@demo.local", papel: "vendedor" },
    { id: "de300000-0000-4000-8000-00000000a003", nome: "Carla Dias", email: "carla.vendedora@demo.local", papel: "vendedor" },
    { id: "de300000-0000-4000-8000-00000000a004", nome: "Diego Alves", email: "diego.admin@demo.local", papel: "administrador" },
  ];
  var ANA = USUARIOS[0].id, BRUNO = USUARIOS[1].id, CARLA = USUARIOS[2].id, DIEGO = USUARIOS[3].id;
  var ORG_ID = "de300000-0000-4000-8000-0000000000f1";
  var SEGMENTOS = [
    ["Atacarejo", ["4711301"]], ["Conveniência", ["4729602"]], ["Distribuidora", ["4639701", "4691500"]],
    ["Empório", ["4729699"]], ["Hortifruti", ["4724500"]], ["Mercearia e minimercado", ["4712100"]],
    ["Padaria", ["4721102"]], ["Supermercado", ["4711302"]],
  ].map(function (s, i) { return { id: "de300000-0000-4000-8000-0000000005" + ("0" + i).slice(-2), nome: s[0], cnaes: s[1] }; });
  function segPorNome(n) { return SEGMENTOS.filter(function (s) { return s.nome === n; })[0]; }
  var MUNICIPIOS = [
    { municipio_ibge: "3509502", nome: "Campinas", uf: "SP", tem_rota: true, ddd: "19",
      bairros: ["Taquaral", "Cambuí", "Barão Geraldo", "Castelo", "Sousas", "Guanabara", "Ouro Verde", "Nova Campinas", "Chapadão", "Vila Industrial", "Bonfim", "Proença"] },
    { municipio_ibge: "3525904", nome: "Jundiaí", uf: "SP", tem_rota: true, ddd: "11",
      bairros: ["Anhangabaú", "Vila Arens", "Eloy Chaves", "Medeiros", "Ponte São João", "Retiro", "Vianelo", "Serra do Japi", "Vila Rami", "Engordadouro"] },
    { municipio_ibge: "3552205", nome: "Sorocaba", uf: "SP", tem_rota: true, ddd: "15",
      bairros: ["Campolim", "Éden", "Wanel Ville", "Vila Hortência", "Santa Rosália", "Além Ponte", "Trujillo", "Jardim Europa", "Mangal", "Vergueiro"] },
  ];
  function muni(c) { return MUNICIPIOS.filter(function (m) { return m.municipio_ibge === c; })[0]; }
  var NOMES = ["Bom Preço", "Santa Luzia", "Irmãos Rossi", "Dona Clara", "Família Bertoni", "Nova Era", "São Jorge", "Primavera",
    "Boa Safra", "Estrela", "Real", "Pinheiro", "Três Irmãos", "Bela Vista", "Do Povo", "Avenida", "Ponto Certo", "Sabor da Terra",
    "Recanto", "Paulista", "Central", "Sol Nascente", "Vale Verde", "Monte Alegre", "Kitanda", "Leão", "Tradição", "Imperial"];
  var PADROES = {
    "Supermercado": ["Supermercado %", "Super %", "Mercado %"],
    "Atacarejo": ["% Atacarejo", "Atacadista %"],
    "Mercearia e minimercado": ["Mercearia %", "Minimercado %"],
    "Padaria": ["Padaria %", "Panificadora %", "Pães %"],
    "Conveniência": ["Conveniência %", "% Express"],
    "Distribuidora": ["Distribuidora %"],
    "Empório": ["Empório %"],
    "Hortifruti": ["Hortifruti %", "Sacolão %"],
  };
  var LINHAS = {
    "Supermercado": ["mercearia", "bebidas", "açougue", "limpeza", "higiene", "hortifruti", "frios"],
    "Atacarejo": ["mercearia", "bebidas", "limpeza", "higiene", "bazar"],
    "Mercearia e minimercado": ["mercearia", "bebidas", "hortifruti", "frios"],
    "Padaria": ["panificação", "confeitaria", "frios", "mercearia", "bebidas"],
    "Conveniência": ["bebidas", "snacks", "mercearia", "tabacaria"],
    "Distribuidora": ["bebidas", "mercearia", "limpeza"],
    "Empório": ["mercearia fina", "vinhos", "frios", "importados"],
    "Hortifruti": ["hortifruti", "mercearia", "laticínios"],
  };
  var RUAS = ["Rua das Palmeiras", "Avenida Brasil", "Rua XV de Novembro", "Rua São Bento", "Avenida das Flores", "Rua Barão de Itapura",
    "Rua Coronel Quirino", "Avenida Independência", "Rua Dom Pedro II", "Rua José Bonifácio", "Avenida Santos Dumont", "Rua do Comércio"];

  // ---------- company generation (same scoring rules as the backend) ----------
  var usados = {};
  function novaEmpresa(segmento, codMuni) {
    var m = muni(codMuni), nome, tent = 0;
    do {
      var base = rnd() < 0.45 ? pick(m.bairros) : pick(NOMES);
      nome = pick(PADROES[segmento] || [segmento + " %"]).replace("%", base);
      tent++;
    } while (usados[nome] && tent < 40);
    if (usados[nome]) nome = nome + " " + (tent + 1);
    usados[nome] = 1;
    var grande = /Atacarejo|Supermercado|Distribuidora/.test(segmento);
    var lojas = grande ? int(1, 9) : int(1, 3);
    var canal = lojas >= 3 ? pick(["comprador central", "central de compras"]) : (rnd() < 0.5 ? "dono compra direto" : null);
    var linhas = LINHAS[segmento].slice().sort(function () { return rnd() - 0.5; }).slice(0, int(2, 4));
    var temSite = rnd() < 0.75, temTel = rnd() < 0.92;
    var s = slug(nome);
    var numero = 99000000 + int(100, 9999);
    return {
      id: uid(),
      cnpj: String(numero) + ("0000" + int(1, 9)).slice(-4) + String(int(10, 99)),
      razao_social: nome + (grande ? " Comércio de Alimentos Ltda" : " Ltda"),
      nome_fantasia: nome,
      situacao_cadastral: rnd() < 0.1 ? "BAIXADA" : "ATIVA",
      municipio_ibge: codMuni,
      segmento: segmento,
      site: temSite ? "https://" + s + ".example.com" : null,
      _x: { lojas: lojas, canal: canal, linhas: linhas, temTel: temTel, slug: s, ddd: m.ddd,
        endereco: pick(RUAS) + ", " + int(12, 2400) + " - " + m.nome + "/SP",
        telefone: "(" + m.ddd + ") 3" + int(100, 999) + "-" + int(1000, 9999), lugar: int(10, 999) },
    };
  }
  function resumoEmpresa(e) { var r = clone(e); delete r._x; return r; }

  function qualificar(c, campanha) {
    var e = c._empresa, x = e._x;
    c.origens = ["google_places", "receita"].concat(e.site ? ["site"] : []);
    c.sinais = { lojas: x.lojas };
    if (x.canal) c.sinais.canal_de_compras = x.canal;
    if (x.linhas.length) c.sinais.linhas_de_produto = x.linhas;
    c.endereco = x.endereco;
    c.contatos = [];
    if (e.site) c.contatos.push({ tipo: "email", valor: "compras@" + x.slug + ".example.com", nome: "Setor de compras", fonte: "site", status_validacao: "valido" });
    if (x.temTel) c.contatos.push({ tipo: "telefone", valor: x.telefone, nome: null, fonte: "google_places", status_validacao: "valido" });
    var t0 = iso(c._t - 30 * DIA), t1 = iso(c._t - 20 * DIA), t2 = iso(c._t - 18 * DIA);
    c.evidencias = [
      { campo: "cnae_principal", valor: segPorNome(e.segmento).cnaes[0], fonte: "receita", url: null, coletado_em: t0 },
      { campo: "razao_social", valor: e.razao_social, fonte: "receita", url: null, coletado_em: t0 },
      { campo: "situacao_cadastral", valor: e.situacao_cadastral, fonte: "receita", url: null, coletado_em: t0 },
      { campo: "endereco", valor: x.endereco, fonte: "google_places", url: "https://maps.example.com/place/" + x.lugar, coletado_em: t1 },
    ];
    if (e.site) c.evidencias.push({ campo: "site", valor: e.site, fonte: "google_places", url: "https://maps.example.com/place/" + x.lugar, coletado_em: t1 });
    if (x.temTel) c.evidencias.push({ campo: "telefone", valor: x.telefone, fonte: "google_places", url: "https://maps.example.com/place/" + x.lugar, coletado_em: t1 });
    if (e.site) c.evidencias.push({ campo: "sinais", valor: JSON.stringify({ lojas: x.lojas, linhas_de_produto: x.linhas, canal_de_compras: x.canal }), fonte: "site", url: e.site, coletado_em: t2 });
    c.modelo = "claude-haiku-5-5"; c.versao_prompt = "c-qualificacao-v1"; c.versao_regras = 1;
    c.motivo_revisao = null; c.em_revisao = false; c.baixa_confianca = false; c.justificativa_tier = null;
    if (e.situacao_cadastral !== "ATIVA") {
      c.status = "recusado"; c.recusa_sugerida = true; c.motivo_recusa = "cnpj_inativo";
      c.nota_total = null; c.tier_sugerido = null; c.nota_aderencia = null; c.nota_potencial = null; c.nota_geografia = null; c.nota_dados = null;
      c.justificativas = {}; c.lacunas = []; c.confianca = null;
      return;
    }
    var noAlvo = campanha.segmento_ids.indexOf(segPorNome(e.segmento).id) >= 0;
    var ader = Math.min(98, (noAlvo ? 58 : 35) + x.lojas * 7 + int(-3, 3));
    var pot = x.canal === "comprador central" || x.canal === "central de compras" ? int(78, 95) : x.canal ? int(52, 64) : int(44, 56);
    var geo = muni(e.municipio_ibge).tem_rota ? 100 : 70;
    var lac = [];
    if (!e.site) lac.push("site oficial");
    if (!x.temTel) lac.push("telefone");
    var dados = 100 - lac.length * 20;
    var total = Math.round((40 * ader + 25 * pot + 20 * geo + 15 * dados) / 100);
    var tier = total >= 80 ? "A" : total >= 60 ? "B" : total >= 40 ? "C" : null;
    c.nota_aderencia = ader; c.nota_potencial = pot; c.nota_geografia = geo; c.nota_dados = dados; c.nota_total = total; c.tier_sugerido = tier;
    c.lacunas = lac;
    c.justificativas = {
      aderencia: e.segmento + " na região, com " + x.lojas + " loja(s)." + (noAlvo ? "" : " Segmento fora do alvo da campanha."),
      potencial: x.canal === "dono compra direto" ? "Compra direta pelo dono; ticket menor e decisão rápida." :
        x.canal ? "Compra centralizada (" + x.canal + ")." : "Canal de compras não identificado.",
      evidencias_citadas: ["E1", "E2"].concat(e.site ? ["E5"] : []),
    };
    var conf = lac.length >= 2 ? 0.55 : lac.length === 1 ? 0.7 : 0.85;
    c.confianca = conf.toFixed(2);
    c.baixa_confianca = conf < 0.6;
    if (!tier) { c.status = "recusado"; c.recusa_sugerida = true; c.motivo_recusa = "fora_do_perfil"; }
    else { c.status = "pendente"; c.recusa_sugerida = false; c.motivo_recusa = null; }
  }

  function ficha(c) {
    var e = c._empresa, x = e._x;
    var linhas = x.linhas.join(", ");
    return e.nome_fantasia + " atua no segmento " + e.segmento.toLowerCase() + ", com " + x.lojas + " loja" + (x.lojas > 1 ? "s" : "") +
      ", e trabalha com " + linhas + "." + (x.canal ? " As compras passam por " + x.canal + "." : "") +
      " Vale a abordagem pela recorrência de compra de " + x.linhas.slice(0, 2).join(" e ") + "." +
      " Gancho: apresentar a tabela de primeira compra e a rota de entrega de " + muni(e.municipio_ibge).nome + ".";
  }

  // ---------- state ----------
  var E; // estado
  function novoCandidato(campanha, empresa, t) {
    return { id: uid(), campanha_id: campanha.id, status: "coletado", criado_em: iso(t), _t: t, _empresa: empresa,
      nota_total: null, tier_sugerido: null, tier_final: null, motivo_recusa: null, recusa_sugerida: false,
      baixa_confianca: false, em_revisao: false, origens: ["google_places", "receita"], promovido: false,
      endereco: null, sinais: {}, nota_aderencia: null, nota_potencial: null, nota_geografia: null, nota_dados: null,
      justificativas: {}, lacunas: [], confianca: null, motivo_revisao: null, justificativa_tier: null,
      modelo: null, versao_prompt: null, versao_regras: null, contatos: [], evidencias: [] };
  }
  function job(tipo, campanha_id, t, extra) {
    var j = { id: uid(), tipo: tipo, campanha_id: campanha_id, status: "concluida", motivo_parada: null, encontradas: 0, gravadas: 0,
      duplicadas: 0, custo_usd: "0.0000", erro: null, criado_em: iso(t), iniciado_em: iso(t + 400), terminado_em: iso(t + 9000) };
    for (var k in extra) j[k] = extra[k];
    E.jobs.unshift(j);
    return j;
  }
  function auditar(usuario, acao, recurso_tipo, recurso_id, detalhes, t) {
    E.seqAud++;
    E.auditoria.unshift({ id: E.seqAud, usuario_id: usuario, acao: acao, recurso_tipo: recurso_tipo, recurso_id: recurso_id,
      detalhes: detalhes || {}, criado_em: iso(t || agora()) });
  }
  function hist(emp, tipo, por, de, para, t, detalhes) {
    emp.historico.push({ tipo: tipo, por_usuario: por, de_usuario: de || null, para_usuario: para || null, detalhes: detalhes || {}, ocorrido_em: iso(t || agora()) });
  }
  function promover(c, por, t, fichaPronta) {
    c.promovido = true;
    var emp = { id: uid(), campanha_id: c.campanha_id, candidato_id: c.id, tier: c.tier_final || c.tier_sugerido, nota_total: c.nota_total,
      ficha_status: fichaPronta ? "pronta" : "preparando", ficha: fichaPronta ? ficha(c) : null, _fichaEm: t + 3500,
      responsavel: null, promovida_em: iso(t), historico: [] };
    hist(emp, "aprovada", ANA, null, null, c._aprovadoEm || t);
    hist(emp, "promovida", por, null, null, t);
    E.empresas.push(emp);
    return emp;
  }

  function semear() {
    var t0 = agora();
    E = { campanhas: [], candidatos: [], empresas: [], jobs: [], auditoria: [], seqAud: 0,
      config: { teto_mensal_usd: "50.00", chaves: [
        { fornecedor: "anthropic", configurada: true, final: "x7Qa", atualizada_em: iso(t0 - 12 * DIA) },
        { fornecedor: "google_places", configurada: true, final: "9fLm", atualizada_em: iso(t0 - 12 * DIA) },
        { fornecedor: "brave", configurada: false, final: null, atualizada_em: null }] } };
    var c1 = { id: uid(), nome: "Varejo alimentar de Campinas e Jundiaí", status: "ativa", limite_empresas: 300, teto_gasto_usd: "10.00",
      criada_em: iso(t0 - 9 * DIA), atualizada_em: iso(t0 - 9 * DIA), municipios_ibge: ["3509502", "3525904"], tiers_alvo: ["A", "B", "C"],
      segmento_ids: ["Atacarejo", "Mercearia e minimercado", "Padaria", "Supermercado"].map(function (n) { return segPorNome(n).id; }),
      membro_ids: [BRUNO, CARLA] };
    var c2 = { id: uid(), nome: "Padarias e conveniência de Sorocaba", status: "ativa", limite_empresas: 150, teto_gasto_usd: "5.00",
      criada_em: iso(t0 - 12 * DIA), atualizada_em: iso(t0 - 1 * DIA), municipios_ibge: ["3552205"], tiers_alvo: ["A", "B"],
      segmento_ids: ["Padaria", "Conveniência", "Empório"].map(function (n) { return segPorNome(n).id; }), membro_ids: [CARLA, BRUNO] };
    var c3 = { id: uid(), nome: "Hortifrútis de Campinas", status: "rascunho", limite_empresas: 80, teto_gasto_usd: "3.00",
      criada_em: iso(t0 - 14 * DIA), atualizada_em: iso(t0 - 2 * HORA), municipios_ibge: ["3509502"], tiers_alvo: ["A", "B", "C"],
      segmento_ids: [segPorNome("Hortifruti").id], membro_ids: [BRUNO] };
    E.campanhas.push(c1, c2, c3);

    // campaign 1: prospected, qualified, triaged, partly in operations
    var tp = t0 - 7 * DIA, segs = ["Supermercado", "Supermercado", "Atacarejo", "Mercearia e minimercado", "Padaria", "Padaria", "Mercearia e minimercado"];
    for (var i = 0; i < 26; i++) {
      var cod = i % 3 === 0 ? "3525904" : "3509502";
      var c = novoCandidato(c1, novaEmpresa(segs[i % segs.length], cod), tp + i * 2000);
      qualificar(c, c1);
      E.candidatos.push(c);
    }
    var custoP = (26 * 0.03).toFixed(4);
    job("prospeccao", c1.id, tp, { encontradas: 28, gravadas: 26, duplicadas: 2, custo_usd: custoP });
    job("qualificacao", c1.id, tp + 60000, { encontradas: 26, gravadas: 26, duplicadas: 0, custo_usd: (26 * 0.012).toFixed(4) });
    auditar(ANA, "login", "usuario", ANA, {}, tp - 5 * MIN);

    var ativos = E.candidatos.filter(function (c) { return c.status === "pendente"; })
      .sort(function (a, b) { return b.nota_total - a.nota_total; });
    var ta = t0 - 5 * DIA;
    var aprovar = ativos.slice(0, 10);
    aprovar.forEach(function (c) { c.status = "aprovado"; c._aprovadoEm = ta; });
    auditar(ANA, "candidatos.aprovados", "campanha", c1.id, { candidatos: aprovar.map(function (c) { return c.id; }) }, ta);
    // a tier the coordinator overrode, and a manual refusal
    var trocado = ativos[11];
    if (trocado) { trocado.tier_final = trocado.tier_sugerido === "A" ? "B" : "A"; trocado.justificativa_tier = "Cliente indicado pelo representante da região";
      auditar(ANA, "candidato.tier_alterado", "candidato", trocado.id, { tier: trocado.tier_final, justificativa: trocado.justificativa_tier }, ta + 20 * MIN); }
    var recusado = ativos[ativos.length - 1];
    if (recusado) { recusado.status = "recusado"; recusado.motivo_recusa = "ja_e_cliente";
      auditar(ANA, "candidato.recusado", "candidato", recusado.id, { motivo: "ja_e_cliente" }, ta + 25 * MIN); }
    // one candidate the AI flagged for review
    var rev = ativos[13];
    if (rev) { rev.em_revisao = true; rev.motivo_revisao = "Endereço do Maps diverge do cadastro da Receita."; }

    var tpr = t0 - 4 * DIA;
    var prom = aprovar.slice(0, 7);
    var emps = prom.map(function (c) { return promover(c, ANA, tpr, true); });
    auditar(ANA, "candidatos.promovidos", "campanha", c1.id, { candidatos: prom.map(function (c) { return c.id; }) }, tpr);
    job("ficha", c1.id, tpr, { encontradas: prom.length, gravadas: prom.length, custo_usd: (prom.length * 0.006).toFixed(4) });
    [[0, BRUNO], [1, CARLA], [2, BRUNO], [4, CARLA]].forEach(function (p, k) {
      var emp = emps[p[0]], t = tpr + (k + 1) * 3 * HORA;
      emp.responsavel = p[1]; hist(emp, "assumida", p[1], null, p[1], t);
      auditar(p[1], "empresa.assumida", "empresa_da_campanha", emp.id, { para: p[1] }, t);
    });
    var emp5 = emps[5], t5 = tpr + 20 * HORA;
    emp5.responsavel = BRUNO; hist(emp5, "atribuida", ANA, null, BRUNO, t5);
    auditar(ANA, "empresa.atribuida", "empresa_da_campanha", emp5.id, { para: BRUNO }, t5);
    auditar(ANA, "exportacao.aprovados", "campanha", c1.id, {}, t0 - 3 * DIA);
    auditar(DIEGO, "teto_mensal.alterado", "organizacao", ORG_ID, { teto_mensal_usd: "50.00" }, t0 - 11 * DIA);
    auditar(DIEGO, "chave_api.alterada", "organizacao", ORG_ID, { fornecedor: "google_places" }, t0 - 12 * DIA);
    E.auditoria.sort(function (a, b) { return a.criado_em < b.criado_em ? 1 : -1; });
    E.auditoria.forEach(function (a, i) { a.id = E.auditoria.length - i; });
    E.seqAud = E.auditoria.length;
  }

  function salvar() { try { sessionStorage.setItem(CHAVE_ESTADO, JSON.stringify({ E: E, contador: contador, seed: seed, usados: usados })); } catch (e) { /* ignore */ } }
  function carregar() {
    try {
      var s = JSON.parse(sessionStorage.getItem(CHAVE_ESTADO) || "null");
      if (s) { E = s.E; contador = s.contador; seed = s.seed; usados = s.usados; return; }
    } catch (e) { /* ignore */ }
    semear(); salvar();
  }

  // ---------- background jobs (advance with wall-clock time) ----------
  function avancar() {
    var t = agora(), mudou = false;
    E.jobs.forEach(function (j) {
      if (j.status !== "na_fila" && j.status !== "executando") return;
      var c = E.campanhas.filter(function (x) { return x.id === j.campanha_id; })[0];
      var inicio = Date.parse(j.criado_em);
      if (j.status === "na_fila" && t - inicio > 1200) { j.status = "executando"; j.iniciado_em = iso(inicio + 1200); mudou = true; }
      if (j.status !== "executando") return;
      if (j.tipo === "prospeccao") {
        var alvo = j._alvo, prontos = Math.min(alvo, Math.floor((t - inicio - 1200) / 450));
        while (j.gravadas < prontos) {
          var seg = SEGMENTOS.filter(function (s) { return c.segmento_ids.indexOf(s.id) >= 0; });
          var e = novaEmpresa(pick(seg).nome, pick(c.municipios_ibge));
          E.candidatos.push(novoCandidato(c, e, t));
          j.gravadas++; j.encontradas++;
          if (rnd() < 0.12) { j.encontradas++; j.duplicadas++; }
          j.custo_usd = (j.gravadas * 0.03).toFixed(4); mudou = true;
        }
        if (j.gravadas >= alvo) {
          j.status = "concluida"; j.terminado_em = iso(t); mudou = true;
          var q = job("qualificacao", c.id, t, { status: "executando", terminado_em: null, iniciado_em: iso(t) });
          q._inicio = t;
        }
      } else if (j.tipo === "qualificacao") {
        var col = E.candidatos.filter(function (x) { return x.campanha_id === c.id && x.status === "coletado"; });
        var aFazer = Math.floor((t - (j._inicio || inicio)) / 350) - j.gravadas;
        col.slice(0, Math.max(0, aFazer)).forEach(function (x) { qualificar(x, c); j.gravadas++; j.encontradas++; });
        j.custo_usd = (j.gravadas * 0.012).toFixed(4);
        if (col.length <= Math.max(0, aFazer)) { j.status = "concluida"; j.terminado_em = iso(t); }
        mudou = true;
      } else if (j.tipo === "ficha") {
        var pend = E.empresas.filter(function (x) { return x.campanha_id === c.id && x.ficha_status === "preparando"; });
        pend.forEach(function (emp) {
          if (t >= emp._fichaEm) { var cand = cand_(emp.candidato_id); emp.ficha = ficha(cand); emp.ficha_status = "pronta"; j.gravadas++; j.encontradas++; }
        });
        j.custo_usd = (j.gravadas * 0.006).toFixed(4);
        if (!pend.some(function (x) { return x.ficha_status === "preparando"; })) { j.status = "concluida"; j.terminado_em = iso(t); }
        mudou = true;
      }
    });
    if (mudou) salvar();
  }

  // ---------- views ----------
  function usuario(id) { return USUARIOS.filter(function (u) { return u.id === id; })[0]; }
  function ref(id) { var u = usuario(id); return u ? { id: u.id, nome: u.nome } : null; }
  function cand_(id) { return E.candidatos.filter(function (c) { return c.id === id; })[0]; }
  function camp_(id) { return E.campanhas.filter(function (c) { return c.id === id; })[0]; }
  function emp_(id) { return E.empresas.filter(function (c) { return c.id === id; })[0]; }
  function gastoCampanha(id) { return E.jobs.filter(function (j) { return j.campanha_id === id; }).reduce(function (s, j) { return s + Number(j.custo_usd); }, 0); }
  function campanhaOut(c, eu) {
    var cs = E.candidatos.filter(function (x) { return x.campanha_id === c.id; });
    var cont = function (st) { return cs.filter(function (x) { return x.status === st; }).length; };
    var vend = eu.papel === "vendedor";
    return { id: c.id, nome: c.nome, status: c.status, limite_empresas: c.limite_empresas, teto_gasto_usd: c.teto_gasto_usd, criada_em: c.criada_em,
      municipios_ibge: c.municipios_ibge, tiers_alvo: c.tiers_alvo,
      segmentos: SEGMENTOS.filter(function (s) { return c.segmento_ids.indexOf(s.id) >= 0; }).map(function (s) { return s.nome; }),
      metricas: vend ? { candidatos: 0, pendentes: 0, aprovados: 0, recusados: 0, na_operacao: E.empresas.filter(function (x) { return x.campanha_id === c.id; }).length, gasto_usd: "0" }
        : { candidatos: cs.length, pendentes: cont("pendente"), aprovados: cont("aprovado"), recusados: cont("recusado"),
          na_operacao: E.empresas.filter(function (x) { return x.campanha_id === c.id; }).length, gasto_usd: gastoCampanha(c.id).toFixed(2) } };
  }
  function campanhaDetalhe(c) {
    return { id: c.id, nome: c.nome, status: c.status, limite_empresas: c.limite_empresas, teto_gasto_usd: c.teto_gasto_usd, criada_em: c.criada_em,
      municipios_ibge: c.municipios_ibge, tiers_alvo: c.tiers_alvo,
      segmentos: SEGMENTOS.filter(function (s) { return c.segmento_ids.indexOf(s.id) >= 0; }).map(function (s) { return { id: s.id, nome: s.nome }; }),
      membros: c.membro_ids.map(ref).filter(Boolean), atualizada_em: c.atualizada_em };
  }
  var CAMPOS_RESUMO = ["id", "campanha_id", "status", "criado_em", "empresa", "nota_total", "tier_sugerido", "tier_final", "motivo_recusa",
    "recusa_sugerida", "baixa_confianca", "em_revisao", "origens", "promovido"];
  function candidatoDetalhe(c) {
    var o = {};
    for (var k in c) if (k[0] !== "_") o[k] = clone(c[k]);
    o.empresa = resumoEmpresa(c._empresa);
    return o;
  }
  function candidatoResumo(c) { var d = candidatoDetalhe(c), o = {}; CAMPOS_RESUMO.forEach(function (k) { o[k] = d[k]; }); return o; }
  function empresaResumo(emp) {
    var c = cand_(emp.candidato_id), camp = camp_(emp.campanha_id);
    return { id: emp.id, campanha_id: emp.campanha_id, campanha_nome: camp.nome, tier: emp.tier, nota_total: emp.nota_total,
      ficha_status: emp.ficha_status, responsavel: ref(emp.responsavel), promovida_em: emp.promovida_em, empresa: resumoEmpresa(c._empresa) };
  }
  function empresaDetalhe(emp, eu) {
    var c = cand_(emp.candidato_id), o = empresaResumo(emp);
    var vê = eu.papel !== "vendedor" || emp.responsavel === eu.id;
    o.endereco = c.endereco; o.sinais = clone(c.sinais); o.ficha = emp.ficha;
    o.contatos = vê ? clone(c.contatos) : []; o.contato_oculto = !vê;
    o.historico = vê ? clone(emp.historico) : [];
    return o;
  }
  function jobOut(j) { var o = {}; for (var k in j) if (k[0] !== "_") o[k] = j[k]; return o; }
  function configOut() {
    var gasto = E.jobs.reduce(function (s, j) { return s + Number(j.custo_usd); }, 0);
    return { teto_mensal_usd: E.config.teto_mensal_usd, gasto_do_mes_usd: gasto.toFixed(4), chaves: clone(E.config.chaves) };
  }

  // ---------- tiny XLSX writer (stored zip) for the "export approved" button ----------
  var CRC = (function () { var t = [], c; for (var n = 0; n < 256; n++) { c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(arquivos) {
    var enc = new TextEncoder(), partes = [], central = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    arquivos.forEach(function (a) {
      var nome = enc.encode(a[0]), dados = enc.encode(a[1]), crc = crc32(dados);
      var cab = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(dados.length), u32(dados.length), u16(nome.length), u16(0));
      partes.push(new Uint8Array(cab), nome, dados);
      central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(dados.length), u32(dados.length),
        u16(nome.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nome);
      off += cab.length + nome.length + dados.length;
    });
    var tamCentral = central.reduce(function (s, p) { return s + p.length; }, 0);
    var fim = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(arquivos.length), u16(arquivos.length), u32(tamCentral), u32(off), u16(0)));
    return new Blob(partes.concat(central, [fim]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  function xlsx(linhas) {
    function esc(v) { return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
    function col(i) { return String.fromCharCode(65 + i); }
    var corpo = linhas.map(function (l, r) {
      return '<row r="' + (r + 1) + '">' + l.map(function (v, i) {
        var refc = col(i) + (r + 1);
        if (v === null || v === undefined) return "";
        return typeof v === "number" ? '<c r="' + refc + '"><v>' + v + "</v></c>" : '<c r="' + refc + '" t="inlineStr"><is><t>' + esc(v) + "</t></is></c>";
      }).join("") + "</row>";
    }).join("");
    return zip([
      ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
      ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ["xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Aprovados" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ["xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
      ["xl/worksheets/sheet1.xml", '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + corpo + "</sheetData></worksheet>"],
    ]);
  }

  // ---------- router ----------
  function json(status, body) {
    return new Response(status === 204 ? null : JSON.stringify(body), { status: status, headers: { "Content-Type": "application/json" } });
  }
  var NEGADO = function () { return json(403, { detail: "Sem permissão" }); };
  var NAO_ACHOU = function () { return json(404, { detail: "Não encontrado" }); };

  function rotear(metodo, caminho, q, corpo, eu, cab) {
    var p = caminho.split("/").filter(Boolean), coord = eu && eu.papel === "coordenador", admin = eu && eu.papel === "administrador", vend = eu && eu.papel === "vendedor";
    // demo login (no token)
    if (p[0] === "demo" && p[1] === "usuarios") return json(200, USUARIOS.map(function (u) { return { id: u.id, nome: u.nome, email: u.email, papel: u.papel, organizacao: ORG_NOME }; }));
    if (p[0] === "demo" && p[1] === "login") { var u = usuario(corpo && corpo.usuario_id); return u ? json(200, { access_token: "demo." + u.id, token_type: "bearer" }) : json(404, { detail: "Usuário não encontrado" }); }
    if (p[0] === "health") return json(200, { status: "ok" });
    if (!eu) return json(401, { detail: "Não autenticado" });

    if (p[0] === "eu" && !p[1]) return json(200, { usuario_id: eu.id, nome: eu.nome, email: eu.email, papel: eu.papel, organizacao: { id: ORG_ID, nome: ORG_NOME } });
    if (p[0] === "eu" && p[1] === "login") { auditar(eu.id, "login", "usuario", eu.id, {}); return json(204); }
    if (p[0] === "catalogo-segmentos") return json(200, clone(SEGMENTOS));
    if (p[0] === "municipios-atendidos") return json(200, MUNICIPIOS.map(function (m) { return { municipio_ibge: m.municipio_ibge, nome: m.nome, uf: m.uf, tem_rota: m.tem_rota }; }));
    if (p[0] === "usuarios") {
      if (vend) return NEGADO();
      return json(200, USUARIOS.filter(function (u) { return !q.get("papel") || u.papel === q.get("papel"); })
        .map(function (u) { return { id: u.id, nome: u.nome, email: u.email, papel: u.papel, ativo: true }; }));
    }
    if (p[0] === "configuracao") {
      if (!admin) return NEGADO();
      if (metodo === "GET") return json(200, configOut());
      if (p[1] === "teto" && metodo === "PUT") { E.config.teto_mensal_usd = Number(corpo.teto_mensal_usd).toFixed(2); auditar(eu.id, "teto_mensal.alterado", "organizacao", ORG_ID, { teto_mensal_usd: E.config.teto_mensal_usd }); return json(200, configOut()); }
      if (p[1] === "chaves") {
        var ch = E.config.chaves.filter(function (k) { return k.fornecedor === p[2]; })[0];
        if (!ch) return NAO_ACHOU();
        if (metodo === "PUT") { var v = String(corpo.chave || ""); ch.configurada = true; ch.final = v.slice(-4); ch.atualizada_em = iso(agora()); auditar(eu.id, "chave_api.alterada", "organizacao", ORG_ID, { fornecedor: p[2] }); }
        if (metodo === "DELETE") { ch.configurada = false; ch.final = null; ch.atualizada_em = iso(agora()); auditar(eu.id, "chave_api.removida", "organizacao", ORG_ID, { fornecedor: p[2] }); }
        return json(200, configOut());
      }
    }
    if (p[0] === "auditoria") {
      if (!admin) return NEGADO();
      var lim = Number(q.get("limite") || 50), antes = q.get("antes_de");
      var itens = E.auditoria.filter(function (a) { return !antes || a.id < Number(antes); }).slice(0, lim);
      var mais = itens.length === lim && E.auditoria.some(function (a) { return a.id < itens[itens.length - 1].id; });
      return json(200, { itens: clone(itens), proximo_antes_de: mais ? itens[itens.length - 1].id : null });
    }
    if (p[0] === "minhas-empresas") {
      if (!vend) return NEGADO();
      return json(200, E.empresas.filter(function (x) { return x.responsavel === eu.id; }).map(empresaResumo));
    }
    if (p[0] === "campanhas" && !p[1]) {
      if (metodo === "GET") {
        return json(200, E.campanhas.filter(function (c) { return !vend || (c.membro_ids.indexOf(eu.id) >= 0 && c.status !== "rascunho"); })
          .sort(function (a, b) { return a.criada_em < b.criada_em ? 1 : -1; }).map(function (c) { return campanhaOut(c, eu); }));
      }
      if (metodo === "POST") {
        if (!coord) return NEGADO();
        var nova = { id: uid(), criada_em: iso(agora()), atualizada_em: iso(agora()) };
        aplicarCampanha(nova, corpo); E.campanhas.push(nova);
        return json(201, campanhaDetalhe(nova));
      }
    }
    if (p[0] === "campanhas" && p[1]) {
      var c = camp_(p[1]);
      if (!c || (vend && c.membro_ids.indexOf(eu.id) < 0)) return NAO_ACHOU();
      if (!p[2]) {
        if (metodo === "GET") return json(200, campanhaDetalhe(c));
        if (metodo === "PUT") { if (!coord) return NEGADO(); aplicarCampanha(c, corpo); c.atualizada_em = iso(agora()); return json(200, campanhaDetalhe(c)); }
      }
      if (p[2] === "execucoes") {
        if (vend) return NEGADO();
        if (metodo === "GET") return json(200, E.jobs.filter(function (j) { return j.campanha_id === c.id; }).map(jobOut));
        if (!coord) return NEGADO();
        if (E.jobs.some(function (j) { return j.campanha_id === c.id && (j.status === "na_fila" || j.status === "executando"); })) return json(409, { detail: "Já existe uma execução em andamento" });
        var j = job("prospeccao", c.id, agora(), { status: "na_fila", iniciado_em: null, terminado_em: null });
        j._alvo = Math.min(c.limite_empresas, int(10, 14));
        if (c.status === "rascunho") c.status = "ativa";
        return json(202, jobOut(j));
      }
      if (p[2] === "qualificacoes") {
        if (!coord) return NEGADO();
        var q2 = job("qualificacao", c.id, agora(), { status: "na_fila", iniciado_em: null, terminado_em: null });
        q2._inicio = agora() + 1200;
        return json(202, { status: "na_fila" });
      }
      if (p[2] === "candidatos") {
        if (vend) return NEGADO();
        var lista = E.candidatos.filter(function (x) { return x.campanha_id === c.id; });
        return json(200, { itens: lista.slice(0, Number(q.get("limite") || 200)).map(candidatoResumo), total: lista.length });
      }
      if (p[2] === "aprovacoes") {
        if (!coord) return NEGADO();
        var ok = [], ign = [];
        (corpo.candidato_ids || []).forEach(function (id) {
          var x = cand_(id);
          if (x && x.campanha_id === c.id && x.status === "pendente") { x.status = "aprovado"; x._aprovadoEm = agora(); ok.push(id); } else ign.push(id);
        });
        if (ok.length) auditar(eu.id, "candidatos.aprovados", "campanha", c.id, { candidatos: ok });
        salvar();
        return json(200, { aprovados: ok, ignorados: ign });
      }
      if (p[2] === "promocoes") {
        if (!coord) return NEGADO();
        if (!cab.get("Idempotency-Key")) return json(422, { detail: [{ type: "missing", loc: ["header", "Idempotency-Key"], msg: "Field required" }] });
        var prom = [], ign2 = [], t = agora();
        (corpo.candidato_ids || []).forEach(function (id) {
          var x = cand_(id);
          if (x && x.campanha_id === c.id && x.status === "aprovado" && !x.promovido) { promover(x, eu.id, t, false); prom.push(id); } else ign2.push(id);
        });
        if (prom.length) {
          auditar(eu.id, "candidatos.promovidos", "campanha", c.id, { candidatos: prom });
          var jf = job("ficha", c.id, t, { status: "executando", iniciado_em: iso(t), terminado_em: null });
        }
        salvar();
        return json(200, { promovidas: prom, ignoradas: ign2 });
      }
      if (p[2] === "empresas") return json(200, E.empresas.filter(function (x) { return x.campanha_id === c.id; })
        .sort(function (a, b) { return b.nota_total - a.nota_total; }).map(empresaResumo));
      if (p[2] === "aprovados.xlsx") {
        if (vend) return NEGADO();
        var linhas = [["Empresa", "Razão social", "CNPJ", "Segmento", "Município (IBGE)", "Endereço", "Site", "Tier", "Nota total", "Aderência", "Potencial", "Geografia", "Dados"]];
        E.candidatos.filter(function (x) { return x.campanha_id === c.id && x.status === "aprovado"; }).forEach(function (x) {
          var e = x._empresa;
          linhas.push([e.nome_fantasia, e.razao_social, e.cnpj, e.segmento, e.municipio_ibge, x.endereco, e.site, x.tier_final || x.tier_sugerido,
            x.nota_total, x.nota_aderencia, x.nota_potencial, x.nota_geografia, x.nota_dados]);
        });
        auditar(eu.id, "exportacao.aprovados", "campanha", c.id, {});
        salvar();
        return new Response(xlsx(linhas), { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
      }
    }
    if (p[0] === "candidatos" && p[1]) {
      var x = cand_(p[1]);
      if (vend) return NEGADO();
      if (!x) return NAO_ACHOU();
      if (!p[2] && metodo === "GET") return json(200, candidatoDetalhe(x));
      if (!coord) return NEGADO();
      if (x.promovido) return json(409, { detail: "Candidato já está na operação" });
      if (p[2] === "recusa") { x.status = "recusado"; x.motivo_recusa = corpo.motivo; x.recusa_sugerida = false; auditar(eu.id, "candidato.recusado", "candidato", x.id, { motivo: corpo.motivo }); salvar(); return json(204); }
      if (p[2] === "restauracao") { x.status = "pendente"; x.motivo_recusa = null; x.recusa_sugerida = false; auditar(eu.id, "candidato.restaurado", "candidato", x.id, {}); salvar(); return json(204); }
      if (p[2] === "tier") { x.tier_final = corpo.tier; x.justificativa_tier = corpo.justificativa || null; auditar(eu.id, "candidato.tier_alterado", "candidato", x.id, { tier: corpo.tier, justificativa: corpo.justificativa }); salvar(); return json(204); }
    }
    if (p[0] === "empresas-da-campanha" && p[1]) {
      var emp = emp_(p[1]);
      if (!emp) return NAO_ACHOU();
      if (!p[2]) return json(200, empresaDetalhe(emp, eu));
      if (p[2] === "assumir") {
        if (!vend) return NEGADO();
        if (emp.responsavel && emp.responsavel !== eu.id) return json(409, { detail: "Outro vendedor já assumiu esta empresa" });
        emp.responsavel = eu.id; hist(emp, "assumida", eu.id, null, eu.id);
        auditar(eu.id, "empresa.assumida", "empresa_da_campanha", emp.id, { para: eu.id }); salvar();
        return json(200, empresaDetalhe(emp, eu));
      }
      if (p[2] === "responsavel") {
        if (!coord) return NEGADO();
        var de = emp.responsavel, para = corpo.vendedor_id;
        emp.responsavel = para; hist(emp, de ? "transferida" : "atribuida", eu.id, de, para);
        auditar(eu.id, de ? "empresa.transferida" : "empresa.atribuida", "empresa_da_campanha", emp.id, de ? { de: de, para: para } : { para: para }); salvar();
        return json(200, empresaDetalhe(emp, eu));
      }
    }
    return NAO_ACHOU();
  }
  function aplicarCampanha(c, b) {
    c.nome = b.nome; c.status = b.status || "rascunho"; c.limite_empresas = Number(b.limite_empresas) || 100;
    c.teto_gasto_usd = Number(b.teto_gasto_usd || 0).toFixed(2); c.municipios_ibge = b.municipios_ibge || [];
    c.tiers_alvo = b.tiers_alvo || ["A", "B", "C"]; c.segmento_ids = b.segmento_ids || []; c.membro_ids = b.membro_ids || [];
    salvar();
  }

  // ---------- fetch interception ----------
  carregar();
  var fetchOriginal = window.fetch.bind(window);
  window.fetch = function (entrada, init) {
    var req = entrada instanceof Request ? entrada : null;
    var url = req ? req.url : String(entrada);
    if (url.indexOf(API) !== 0) return fetchOriginal(entrada, init);
    var metodo = ((init && init.method) || (req && req.method) || "GET").toUpperCase();
    var cab = new Headers((init && init.headers) || (req && req.headers) || {});
    var corpoP = init && init.body != null ? Promise.resolve(String(init.body)) : req ? req.text() : Promise.resolve("");
    return corpoP.then(function (texto) {
      var u = new URL(url), corpo = null;
      try { corpo = texto ? JSON.parse(texto) : null; } catch (e) { corpo = null; }
      var tok = (cab.get("Authorization") || "").replace(/^Bearer demo\./, "");
      avancar();
      var resp = rotear(metodo, u.pathname, u.searchParams, corpo || {}, usuario(tok), cab);
      salvar();
      return new Promise(function (ok) { setTimeout(function () { ok(resp); }, 60 + Math.random() * 120); });
    });
  };
})();
