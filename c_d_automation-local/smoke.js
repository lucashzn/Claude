// Browser smoke test of the running demo: logs in as each demo user and screenshots the
// first screen. Usage: node smoke.js  (needs start.sh running; uses the preinstalled Playwright)
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); let falhou = false;
  for (const nome of ['Ana Lima', 'Bruno Souza']) {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    const erros = []; p.on('console', m => m.type() === 'error' && erros.push(m.text()));
    await p.goto('http://localhost:5173'); await p.getByText(nome).click();
    await p.waitForTimeout(2500);
    const arq = `screenshots/${nome.split(' ')[0].toLowerCase()}.png`;
    await p.screenshot({ path: arq, fullPage: true });
    const texto = (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 160);
    console.log(`${nome}: ${arq} | ${texto} | console errors: ${erros.length}`);
    if (erros.length) { falhou = true; console.log(erros); }
    await p.close();
  }
  await b.close(); process.exit(falhou ? 1 : 0);
})();
