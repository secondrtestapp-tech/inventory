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
      if(req.method()==='GET') return route.fulfill({status:200, contentType:'application/json', headers:{'access-control-allow-origin':'*'}, body: JSON.stringify({positions: opt.rows ? opt.rows() : []})});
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

  const SLOW = ms => async b => { await new Promise(r=>setTimeout(r,ms)); return {ok:true, photoUrls:(b.photos||[]).map((_,i)=>'https://drive.google.com/file/d/ID'+i+'/view'), audioUrls:[]}; };
  const cards = page => page.evaluate(()=>Array.from(document.querySelectorAll('#positions .position-card')).map(c=>c.querySelector('.pos-num').textContent+'|'+c.querySelector('.pos-text').textContent.trim()));

  console.log('S1 фоновое обновление не стирает позицию, пока она отправляется');
  { let serverRows = [];
    const {page,log,ctx} = await mk(SLOW(2500), { rows: () => serverRows });
    await page.evaluate(()=>{ currentPackNum='001'; positions=[]; });
    await page.evaluate(()=>{ const o = { id:nextId++, num:1, text:'первая', qty:3, photos:[], comment:null, audioClips:[], audioLinks:[], videoLinks:['https://drive.google.com/file/d/V1/view'] }; positions.push(o); render(); window.__o = o; sendPositionToServer('001', o); });
    ok((await cards(page)).join()==='1|⏳ первая', 'сразу после «Закрыть позицию» позиция в списке с ⏳: '+(await cards(page)).join());
    await page.evaluate(()=>backgroundSync()); // сервер ещё не знает позицию
    ok((await cards(page)).join()==='1|⏳ первая', 'после фонового обновления позиция на месте: '+(await cards(page)).join());
    ok(await page.evaluate(()=>document.getElementById('posCount').textContent)==='1', 'счётчик показывает 1');
    await page.waitForTimeout(3000);
    serverRows = [{ pack:'001', num:1, text:'первая', qty:3, photos:[], comment:'', audioLinks:[], videoLinks:['https://drive.google.com/file/d/V1/view'] }];
    ok((await cards(page)).join()==='1|первая', 'после ответа сервера ⏳ исчез: '+(await cards(page)).join());
    ok(await page.evaluate(()=>sendingPositions.size)===0, 'реестр отправляемых пуст');
    await page.evaluate(()=>backgroundSync());
    ok((await cards(page)).join()==='1|первая', 'обычное обновление после отправки работает: '+(await cards(page)).join());
    await ctx.close(); }

  console.log('S2 правка существующей позиции: на экране остаётся новый текст, пока идёт отправка');
  { let serverRows = [{ pack:'001', num:2, text:'старый', qty:1, photos:[], comment:'', audioLinks:[], videoLinks:[] }];
    const {page,log,ctx} = await mk(SLOW(2500), { rows: () => serverRows });
    await page.evaluate(async ()=>{ currentPackNum='001'; positions=[]; await backgroundSync(); });
    ok((await cards(page)).join()==='2|старый', 'исходно: '+(await cards(page)).join());
    await page.evaluate(()=>{ const p = positions.find(x=>x.num===2); p.text='новый'; render(); sendPositionToServer('001', p); });
    await page.evaluate(()=>backgroundSync());
    ok((await cards(page)).join()==='2|⏳ новый', 'сервер отдаёт старое, на экране новое: '+(await cards(page)).join());
    await page.waitForTimeout(3000);
    serverRows = [{ pack:'001', num:2, text:'новый', qty:1, photos:[], comment:'', audioLinks:[], videoLinks:[] }];
    await page.evaluate(()=>backgroundSync());
    ok((await cards(page)).join()==='2|новый', 'после отправки: '+(await cards(page)).join());
    await ctx.close(); }

  console.log('S3 переоткрытие пачки во время отправки тоже не стирает позицию');
  { const {page,log,ctx} = await mk(SLOW(2500), { rows: () => [] });
    await page.evaluate(()=>{ currentPackNum='001'; positions=[]; const o = { id:nextId++, num:1, text:'первая', qty:1, photos:[], comment:null, audioClips:[], audioLinks:[], videoLinks:[] }; positions.push(o); render(); sendPositionToServer('001', o); });
    await page.evaluate(()=>switchToPack('001'));
    await page.waitForTimeout(300);
    ok((await cards(page)).join()==='1|⏳ первая', 'после повторного открытия пачки: '+(await cards(page)).join());
    await page.waitForTimeout(3000);
    await ctx.close(); }

  console.log('S4 отправка не удалась: позиция остаётся с ⏳ и уходит в очередь');
  { const {page,log,ctx} = await mk(async b=>({ok:false, error:'нет связи'}), { rows: () => [] });
    await page.evaluate(async ()=>{ currentPackNum='001'; positions=[]; const o = { id:nextId++, num:1, text:'первая', qty:1, photos:[], comment:null, audioClips:[], audioLinks:[], videoLinks:[] }; positions.push(o); render(); await sendPositionToServer('001', o); await backgroundSync(); });
    ok((await cards(page)).join()==='1|⏳ первая', 'позиция на месте с ⏳: '+(await cards(page)).join());
    ok(await page.evaluate(()=>pendingCount)===1 && await page.evaluate(()=>sendingPositions.size)===0, 'в очереди 1, реестр пуст');
    await ctx.close(); }

  await browser.close(); srv.close();
  console.log(fails? ('ПРОВАЛОВ: '+fails) : 'ВСЕ ТЕСТЫ ПРОШЛИ');
  process.exit(fails?1:0);
})();
