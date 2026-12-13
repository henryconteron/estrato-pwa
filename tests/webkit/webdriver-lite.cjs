// Cliente WebDriver mínimo (W3C) para probar Estrato Geología en WebKit real
// mediante WebKitWebDriver (WebKitGTK). Sin dependencias externas.
'use strict';
const http = require('node:http');

function call(base, method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(base + path), data = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const req = http.request({hostname: url.hostname, port: url.port, path: url.pathname, method,
      headers: data ? {'content-type': 'application/json', 'content-length': data.length} : {}}, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json; try { json = JSON.parse(text); } catch { return reject(new Error('Respuesta no JSON: ' + text.slice(0, 200))); }
        if (json.value && json.value.error) return reject(new Error(json.value.error + ': ' + json.value.message));
        resolve(json.value);
      });
    });
    req.on('error', reject);
    req.setTimeout(600000, () => req.destroy(new Error('Tiempo de espera agotado en WebDriver')));
    if (data) req.write(data);
    req.end();
  });
}

class Session {
  static async create(base = process.env.WEBDRIVER_URL || 'http://127.0.0.1:4444') {
    const value = await call(base, 'POST', '/session', {capabilities: {alwaysMatch: {
      browserName: 'MiniBrowser', unhandledPromptBehavior: 'accept',
      'webkitgtk:browserOptions': {binary: process.env.WEBKIT_MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation']}}}});
    const s = new Session(base, value.sessionId); s.capabilities = value.capabilities;
    await s.cmd('POST', '/timeouts', {script: 600000, pageLoad: 120000, implicit: 0});
    return s;
  }
  constructor(base, id) { this.base = base; this.id = id; }
  cmd(method, path, body) { return call(this.base, method, '/session/' + this.id + path, body); }
  go(url) { return this.cmd('POST', '/url', {url}); }
  close() { return this.cmd('DELETE', ''); }
  setSize(width, height) { return this.cmd('POST', '/window/rect', {width, height}); }
  async screenshot() { return Buffer.from(await this.cmd('GET', '/screenshot'), 'base64'); }
  /* Ejecuta una función asíncrona en la página. fn se serializa: no usa variables externas. */
  async run(fn, ...args) {
    const script = 'const done=arguments[arguments.length-1];const args=Array.prototype.slice.call(arguments,0,-1);' +
      'Promise.resolve().then(()=>(' + fn.toString() + ')(...args)).then(v=>done({ok:true,v:v===undefined?null:v}),e=>done({ok:false,e:e&&e.message!==undefined?(e.name||"Error")+": "+e.message+" | "+(e.stack||""):String(e)}));';
    const result = await this.cmd('POST', '/execute/async', {script, args});
    if (!result.ok) throw new Error('Error en la página: ' + result.e);
    return result.v;
  }
  async waitFor(fn, timeout = 30000, ...args) {
    const start = Date.now();
    for (;;) {
      let value; try { value = await this.run(fn, ...args); } catch (e) { value = false; if (Date.now() - start > timeout) throw e; }
      if (value) return value;
      if (Date.now() - start > timeout) throw new Error('Condición no cumplida: ' + fn.toString().slice(0, 160));
      await new Promise(r => setTimeout(r, 150));
    }
  }
  async find(css) { const v = await this.cmd('POST', '/element', {using: 'css selector', value: css}); return Object.values(v)[0]; }
  async click(css) { return this.cmd('POST', '/element/' + await this.find(css) + '/click', {}); }
  async type(css, text) { const el = await this.find(css); await this.cmd('POST', '/element/' + el + '/clear', {}); return this.cmd('POST', '/element/' + el + '/value', {text: String(text)}); }
  async upload(css, path) { const el = await this.find(css); return this.cmd('POST', '/element/' + el + '/value', {text: path}); }
}
module.exports = {Session};
