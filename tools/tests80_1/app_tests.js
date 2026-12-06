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

  console.log('T1 повторы из очереди не накладываются');
  { const {page,log,ctx} = await mk(async b=>{ await new Promise(r=>setTimeout(r,300)); return {ok:true, photoUrls:(b.photos||[]).map((_,i)=>'https://drive.google.com/file/d/ID'+i+'/view'), audioUrls:[]}; });
    await page.evaluate(async ()=>{ await dbAddPending({type:'position',pack:'001',posNum:1,qty:1,text:'a',comment:'',photos:[],photoIds:[],audioClips:[]}); await dbAddPending({type:'position',pack:'001',posNum:2,qty:1,text:'b',comment:'',photos:[],photoIds:[],audioClips:[]}); });
    await page.evaluate(()=>{ retryPendingSaves(); retryPendingSaves(); retryPendingSaves(); window.dispatchEvent(new Event('online')); });
    await page.waitForTimeout(1500);
    ok(log.posts.length===2, 'на сервер ушло 2 запроса (было: '+log.posts.length+')');
    ok(log.max===1, 'одновременно не больше 1 запроса (max='+log.max+')');
    ok(await page.evaluate(()=>pendingCount)===0, 'очередь пуста');
    await ctx.close(); }

  console.log('T2 запросы по одному');
  { const {page,log,ctx} = await mk(async b=>{ await new Promise(r=>setTimeout(r,200)); return {ok:true, photoUrls:[], audioUrls:[]}; });
    await page.evaluate(()=>{ for(let i=1;i<=4;i++) sendToServer({type:'position',pack:'001',posNum:i,qty:1,text:'t'+i,comment:'',photos:[],audioClips:[]}); sendToServer({type:'delete_position',pack:'001',posNum:9}); });
    ok(await page.evaluate(()=>inflightSends)===5, 'inflightSends считает и ждущих в очереди');
    await page.waitForTimeout(1800);
    ok(log.posts.length===5 && log.max===1, 'ушло 5, одновременно max='+log.max);
    ok(log.posts.map(p=>p.type==='position'?p.posNum:'d').join()==='1,2,3,4,d', 'порядок сохранён');
    ok(await page.evaluate(()=>inflightSends)===0, 'inflightSends вернулся в 0');
    await ctx.close(); }

  console.log('T3 таймаут');
  { const {page,log,ctx} = await mk(async b=>'hang');
    await page.evaluate(()=>{ window.sendTimeoutMs = ()=>400; });
    const t0 = Date.now();
    const r = await page.evaluate(()=>sendToServer({type:'position',pack:'001',posNum:1,qty:1,text:'x',comment:'',photos:[],audioClips:[]}));
    ok(!r.ok && /не ответил/.test(r.error) && Date.now()-t0<3000, 'ответ-ошибка по таймауту: '+r.error);
    ok(await page.evaluate(()=>sendTimeoutMs.toString().length)>0, '(функция есть)');
    await ctx.close(); }
  { const {page,ctx} = await mk(async b=>({ok:true}));
    const v = await page.evaluate(()=>[sendTimeoutMs(0), sendTimeoutMs(1048576), sendTimeoutMs(100*1048576)]);
    ok(v[0]===30000 && v[1]===70000 && v[2]===300000, 'формула таймаута: '+v.join('/'));
    await ctx.close(); }

  console.log('T4 сохранение позиции: ID, замена data: на ссылки');
  { const {page,log,ctx} = await mk(async b=>({ok:true, photoUrls:b.photos.map((p,i)=>p.startsWith('data:')?'https://drive.google.com/file/d/NEW'+i+'/view':p), audioUrls:(b.audioClips||[]).map((c,i)=>c.url.startsWith('data:')?'https://drive.google.com/file/d/AUD'+i+'/view':c.url)}));
    const A=DATA(1), B=DATA(2);
    const res = await page.evaluate(async ([A,B])=>{
      currentPackNum='001';
      const obj = { id:nextId++, num:5, text:'т', qty:1, photos:[A,'https://drive.google.com/file/d/OLD/view',B,A], comment:null, audioClips:[{url:'data:audio/webm;base64,QUJD', role:'note'}], audioLinks:['data:audio/webm;base64,QUJD'] };
      positions.push(obj); locallyPhotographedPositions.add('001:5');
      await sendPositionToServer('001', obj);
      return { photos: obj.photos, audio: obj.audioClips, links: obj.audioLinks, key: locallyPhotographedPositions.has('001:5') };
    }, [A,B]);
    const p = log.posts[0];
    ok(p.photoIds.length===4 && p.photoIds[0] && p.photoIds[1]==='' && p.photoIds[2] && p.photoIds[3]===p.photoIds[0]+'-2', 'photoIds: '+JSON.stringify(p.photoIds));
    ok(p.photoIds[0]!==p.photoIds[2], 'разные картинки — разные ID');
    ok(p.audioClips[0].sid && p.audioClips[0].role==='note', 'у аудио есть sid');
    ok(res.photos.every(u=>!u.startsWith('data:')), 'в списке нет data: '+JSON.stringify(res.photos));
    ok(res.photos[0].includes('NEW0') && res.photos[3].includes('NEW3') && res.photos[1].includes('OLD'), 'ссылки на своих местах');
    ok(res.audio[0].url.includes('AUD0') && res.links[0].includes('AUD0'), 'аудио заменено на ссылку');
    ok(res.key===false, 'ключ «снято локально» снят');
    // одинаковое содержимое — одинаковый ID
    const ids = await page.evaluate(async ([A])=>[await contentId(A), await contentId(A)], [A]);
    ok(ids[0]===ids[1], 'ID стабилен');
    await ctx.close(); }

  console.log('T5 нет связи → очередь → повтор заменяет картинки');
  { let fail = true;
    const {page,log,ctx} = await mk(async b=>{ if(fail) return 'hang'; return {ok:true, photoUrls:b.photos.map((p,i)=>'https://drive.google.com/file/d/Q'+i+'/view'), audioUrls:[]}; });
    await page.evaluate(()=>{ window.sendTimeoutMs = ()=>300; });
    const A=DATA(7);
    await page.evaluate(async A=>{
      currentPackNum='001';
      const obj = { id:nextId++, num:6, text:'т', qty:1, photos:[A], comment:null, audioClips:[], audioLinks:[] };
      positions.push(obj); locallyPhotographedPositions.add('001:6');
      await sendPositionToServer('001', obj);
    }, A);
    ok(await page.evaluate(()=>pendingCount)===1, 'после таймаута позиция в очереди');
    const idFirst = log.posts[0].photoIds[0];
    const posts = () => log.posts.filter(p=>p.type==='position');
    fail = false;
    await page.evaluate(()=>retryPendingSaves());
    ok(posts().length===2 && posts()[1].photoIds[0]===idFirst, 'повтор с тем же ID: '+idFirst);
    const s = await page.evaluate(()=>({ ph: positions.find(p=>p.num===6).photos, key: locallyPhotographedPositions.has('001:6'), pc: pendingCount }));
    ok(s.ph[0].includes('Q0') && !s.key && s.pc===0, 'после повтора: ссылка вместо data:, очередь пуста');
    await ctx.close(); }

  console.log('T6 запись, убранная из очереди, не отправляется');
  { const {page,log,ctx} = await mk(async b=>({ok:true}));
    const r = await page.evaluate(async ()=>{
      await dbAddPending({type:'position',pack:'001',posNum:3,qty:1,text:'старая',comment:'',photos:[],audioClips:[]});
      const it = (await dbGetAllPending())[0];
      await dbDeletePending(it.id);
      return await sendToServer(it.payload, it.id);
    });
    ok(r.skipped===true && log.posts.length===0, 'пропущено, на сервер ничего не ушло');
    await ctx.close(); }

  console.log('T7 фото пачки: photoId');
  { const {page,log,ctx} = await mk(async b=>({ok:true, url:'https://drive.google.com/file/d/PP/view'}));
    await page.evaluate(async A=>{ currentPackNum='001'; await sendPackPhotoToServer('001', A, 1); }, DATA(3));
    ok(log.posts[0].type==='pack_photo' && log.posts[0].photoId && log.posts[0].photoId.length>=16, 'photoId в запросе: '+log.posts[0].photoId);
    await ctx.close(); }

  await browser.close(); srv.close();
  console.log(fails? ('ПРОВАЛОВ: '+fails) : 'ВСЕ ТЕСТЫ ПРОШЛИ');
  process.exit(fails?1:0);
})();
