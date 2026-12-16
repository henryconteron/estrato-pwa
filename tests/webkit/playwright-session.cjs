// Reutiliza los escenarios de WebKitGTK en Chromium y WebKit de Playwright.
const {Session: Driver} = require('./webdriver-lite.cjs');
const pw = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

class Session extends Driver {
  static async create() {
    const engine = process.env.ESTRATO_ENGINE;
    if (!['chromium','webkit'].includes(engine)) throw Error('Motor desconocido');
    const browser = await pw[engine].launch(engine === 'chromium' ? {executablePath:process.env.ESTRATO_BROWSER} : {});
    const s = new Session();
    s.browser = browser;
    s.page = await browser.newPage();
    s.page.on('dialog', dialog => dialog.accept());
    s.page.on('pageerror', error => console.error(error.message));
    s.capabilities = {browserVersion:browser.version()};
    return s;
  }
  go(url) { return this.page.goto(url,{waitUntil:'domcontentloaded'}); }
  close() { return this.browser.close(); }
  setSize(width,height) { return this.page.setViewportSize({width,height}); }
  screenshot() { return this.page.screenshot(); }
  run(fn,...args) { return this.page.evaluate('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')'); }
  click(css) { return this.page.locator(css).click(); }
  type(css,value) { return this.page.locator(css).fill(String(value)); }
  upload(css,path) { return this.page.locator(css).setInputFiles(path); }
}
module.exports = {Session};
