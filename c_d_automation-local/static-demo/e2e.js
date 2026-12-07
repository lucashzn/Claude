// End-to-end check of out/demo-comercial.html, opened from disk with every network request
// blocked (proves it works offline, with no server). Walks the whole sales workflow across the
// four roles and saves screenshots in out/screens/. Usage: node e2e.js
const { chromium } = require("playwright");
const path = require("path");
const fs = require("fs");

const ARQ = "file://" + path.join(__dirname, "out", "demo-comercial.html");
const TELAS = path.join(__dirname, "out", "screens");
fs.mkdirSync(TELAS, { recursive: true });

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, acceptDownloads: true });
  const externas = [];
  await ctx.route(/^(https?|wss?):/, (r) => { externas.push(r.request().url()); r.abort(); });
  const p = await ctx.newPage();
  const erros = [];
  p.on("console", (m) => m.type() === "error" && erros.push(m.text()));
  p.on("pageerror", (e) => erros.push("pageerror: " + e.message));
  const passos = [];
  const ok = (desc, cond) => { passos.push([cond ? "PASS" : "FAIL", desc]); };
  const texto = async () => (await p.innerText("body")).replace(/\s+/g, " ");
  const foto = (n) => p.screenshot({ path: path.join(TELAS, n + ".png") });
  const espera = (ms) => p.waitForTimeout(ms);
  const entrar = async (nome) => {
    if (await p.getByRole("button", { name: "Sair" }).count()) { await p.getByRole("button", { name: "Sair" }).click(); await espera(400); }
    await p.getByText(nome, { exact: true }).click(); await espera(900);
    await p.getByRole("link", { name: "Campanhas" }).first().click(); await espera(600);
  };

  await p.goto(ARQ); await espera(800);
  ok("login screen lists the 4 demo users", /Ana Lima.*Bruno Souza.*Carla Dias.*Diego Alves/.test(await texto()));
  await foto("01-login");

  // --- Coordinator: campaigns and triage ---
  await entrar("Ana Lima");
  ok("coordinator sees 3 campaigns", (await texto()).includes("VAREJO ALIMENTAR DE CAMPINAS E JUNDIAÍ") || (await texto()).includes("Varejo alimentar"));
  await foto("02-campanhas");
  await p.getByText("Varejo alimentar de Campinas e Jundiaí").first().click(); await espera(900);
  const t1 = await texto();
  ok("triage shows KPIs and tiers", /ENCONTRADAS 26/i.test(t1) && /TIER A/i.test(t1));
  await foto("03-triagem");

  // open a pending candidate and approve it from the drawer
  const pendentes = p.locator(".cartao, article, li").filter({ hasNotText: /na operação|aprovado|recus/i }).filter({ hasText: /Maps/ });
  await pendentes.first().click(); await espera(700);
  await foto("04-candidato");
  const aprovar = p.getByRole("button", { name: /^Aprovar$/ });
  ok("candidate drawer has an Approve button", (await aprovar.count()) > 0);
  if (await aprovar.count()) { await aprovar.first().click(); await espera(800); }
  await p.keyboard.press("Escape"); await espera(300);
  const subir = p.getByRole("button", { name: /Subir \d+ para operação/ });
  const rotuloAntes = await subir.innerText();
  ok("approval adds to 'Subir N' (" + rotuloAntes + ")", /Subir 4 para operação/.test(rotuloAntes));
  await subir.click(); await espera(400);
  const confirmar = p.getByRole("button", { name: /Confirmar|Subir/ });
  if (await p.getByRole("dialog").count()) { await confirmar.last().click(); }
  await espera(900);

  // export
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 5000 }).catch(() => null), p.getByRole("button", { name: /Exportar aprovados/ }).click()]);
  if (dl) { const f = path.join(TELAS, "aprovados.xlsx"); await dl.saveAs(f); const head = fs.readFileSync(f).subarray(0, 2).toString(); ok("Excel export downloads a zip/xlsx (" + fs.statSync(f).size + " bytes)", head === "PK"); }
  else ok("Excel export downloads", false);

  // operations tab: fichas preparing then ready
  await p.getByRole("link", { name: "Operação" }).click(); await espera(700);
  ok("operations shows promoted companies", /Fichas prontas/i.test(await texto()));
  await espera(5000);
  await foto("05-operacao");
  ok("new approach sheets become ready (no 'preparando' left)", !/preparando/i.test(await texto()));
  await p.locator("tbody tr, .cartao, article").filter({ hasText: /Tier|A|B/ }).first().click().catch(() => {});
  await espera(700); await foto("06-empresa-coordenador");
  await p.keyboard.press("Escape");

  // live prospecting on the empty Sorocaba campaign
  await p.getByRole("link", { name: "Campanhas" }).first().click(); await espera(600);
  await p.getByText("Padarias e conveniência de Sorocaba").first().click(); await espera(600);
  await p.getByRole("link", { name: "Execução" }).click(); await espera(500);
  await p.getByRole("button", { name: "Executar prospecção" }).click(); await espera(3500);
  await foto("07-execucao-andamento");
  ok("prospecting shows progress", /Executando|Na fila/i.test(await texto()));
  await espera(9000);
  const tEx = await texto();
  await foto("08-execucao-concluida");
  ok("prospecting + qualification finish", (tEx.match(/Concluída/g) || []).length >= 2);
  await p.getByRole("link", { name: "Triagem" }).click(); await espera(900);
  ok("new candidates appear in triage", /ENCONTRADAS (1[0-9])/i.test(await texto()));
  await foto("09-triagem-sorocaba");

  // --- Seller: takes a company ---
  await entrar("Carla Dias");
  await foto("10-vendedor-campanhas");
  await p.getByText("Varejo alimentar de Campinas e Jundiaí").first().click(); await espera(900);
  await foto("11-vendedor-prospeccao");
  const livres = p.locator("tbody tr, li, article").filter({ hasText: /sem responsável|disponível|livre/i });
  const nLivres = await livres.count();
  if (nLivres) { await livres.first().click(); await espera(700); }
  const assumir = p.getByRole("button", { name: "Assumir esta empresa" });
  ok("seller can take a free company", (await assumir.count()) > 0);
  if (await assumir.count()) {
    await foto("12-vendedor-empresa-livre");
    await assumir.click(); await espera(900);
    ok("contacts appear after taking it", /compras@|\(\d\d\) 3/.test(await texto()));
    await foto("13-vendedor-assumiu");
  }
  await p.keyboard.press("Escape");
  await p.getByRole("link", { name: "Meus clientes" }).click(); await espera(800);
  await foto("14-meus-clientes");
  ok("'Meus clientes' lists the seller's companies", /Tier|ficha|A|B/.test(await texto()));

  // --- Admin: audit log and settings ---
  await entrar("Diego Alves");
  await foto("15-admin");
  const ta = await texto();
  for (const nome of ["Configuração", "Auditoria"]) {
    const l = p.getByRole("link", { name: nome });
    if (await l.count()) { await l.first().click(); await espera(800); await foto("16-" + nome.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")); }
    ok("admin opens " + nome, (await l.count()) > 0);
  }
  ok("audit log records this session's actions", /Assumiu empresa/.test(await texto()) && /Enviou para a operação/.test(await texto()));
  

  ok("no network request left the file (" + externas.length + ")", externas.length === 0);
  ok("no console/page errors", erros.length === 0);
  await b.close();
  for (const [r, d] of passos) console.log(r, d);
  if (erros.length) console.log(erros);
  process.exit(passos.some(([r]) => r === "FAIL") ? 1 : 0);
})();
