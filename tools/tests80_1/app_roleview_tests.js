const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
const html = fs.readFileSync('/home/claude/inventory/index.html');
const srv = http.createServer((q,s)=>{ s.writeHead(200,{'content-type':'text/html'}); s.end(html); }).listen(0);
const EXEC = 'https://script.google.com/macros/s/AKfycbyph9mWX7eqImQWwJWdaQVyFCZQ4VkPS5wUO7kCfTFTE6NIlmXsRqgdxL01Mu49hI2a4g/exec';
let fails = 0;
const ok = (c, m) => { console.log((c?'  ok  ':'  FAIL ')+m); if(!c) fails++; };
(async()=>{
  const browser = await chromium.launch();
  async function mk(handler, opt){
    opt = opt || {};
    const ctx = await browser.newContext();
    if(opt.auth !== false) await ctx.addInitScript(a => { try{ localStorage.setItem('opis_auth_v1', JSON.stringify(a)); localStorage.setItem('opis_project_v1', 'тест'); }catch(e){} },
      Object.assign({ session:'S.ESSION', exp: Math.floor(Date.now()/1000)+86400*14, email:'ivan@test.app', projects:[{ code:'тест', name:'First Project (тест)', role:'Редактор' }] }, opt.auth || {}));
    const page = await ctx.newPage();
    const log = { posts: [], cur:0, max:0 };
    await page.route(EXEC+'*', async route => {
      const req = route.request();
      if(req.method()==='GET') return route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify({positions:[]})});
      let body; try{ body = JSON.parse(req.postData()); }catch(e){ body = {}; }
      if(body.type === 'auth_check' || body.type === 'auth_login'){
        log.auth = (log.auth||[]).concat([body]);
        const rr = opt.authReply ? opt.authReply(body) : { ok:true, email:'ivan@test.app', noAccess:false, projects:[{ code:'тест', name:'First Project (тест)', role:'Редактор' }] };
        return route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify(rr)});
      }
      log.posts.push(body); log.cur++; log.max = Math.max(log.max, log.cur);
      const r = await handler(body, log);
      log.cur--;
      if(r === 'hang') return; // не отвечаем
      route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify(r)});
    });
    await page.goto('http://localhost:'+srv.address().port+'/');
    await page.waitForTimeout(500);
    return { page, log, ctx };
  }
  const DATA = (n)=>'data:image/jpeg;base64,'+Buffer.from('img'+n+'x'.repeat(200)).toString('base64');

  const vis = (page) => page.evaluate(()=>{ const b = document.querySelector('#packListSheet .sheet-actions button'); const st = getComputedStyle(b.parentElement); return st.display !== 'none' && b.offsetParent !== null; });
  for (const [role, expect] of [['Просмотр', false], ['Оператор', true], ['Редактор', true]]) {
    console.log('R ' + role + ': кнопка «+ Новая / другая пачка» ' + (expect ? 'есть' : 'скрыта'));
    const {page,ctx} = await mk(async b=>({ok:true}), { auth: { projects:[{ code:'тест', name:'First Project (тест)', role }] }, authReply: b => ({ ok:true, email:'ivan@test.app', noAccess:false, role, projects:[{ code:'тест', name:'First Project (тест)', role }] }) });
    await page.evaluate(()=>{ currentPackNum='001'; openPackList(); });
    await page.waitForTimeout(500);
    ok(await page.evaluate(()=>document.body.classList.contains('role-view')) === !expect, 'role-view: '+(!expect));
    ok((await vis(page)) === expect, 'кнопка видна: ' + expect);
    if(!expect) ok(await page.evaluate(()=>document.querySelectorAll('#packListItems .pack-list-item').length) >= 1, 'список пачек остаётся (текущая пачка кликабельна)');
    await ctx.close();
  }
  await browser.close(); srv.close();
  console.log(fails? ('ПРОВАЛОВ: '+fails) : 'ВСЕ ТЕСТЫ ПРОШЛИ');
  process.exit(fails?1:0);
})();
