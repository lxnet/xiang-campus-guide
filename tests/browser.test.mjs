import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../server.mjs';

const screenshot=name=>fileURLToPath(new URL(`../screenshots/${name}.png`,import.meta.url));
const dormLabels=[['dorm1','一公寓'],['dorm2','二公寓'],['dorm3','三公寓'],['dorm4','四公寓'],['dorm5','五公寓'],['dorm6','六公寓'],['dorm7','七公寓'],['dorm8','八公寓'],['dorm9','九公寓']];

test('desktop golden paths, failures, keyboard, privacy controls and mobile layout', {timeout:120000}, async t=>{
  const server=createAppServer({env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:960},deviceScaleFactor:1,reducedMotion:'reduce'});
  const page=await context.newPage();
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  const consoleErrors=[];
  page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
  try{
    await page.goto(origin);
    await page.locator('#model-loading').waitFor({state:'hidden'});
    await page.locator('#scene canvas').waitFor({state:'visible'});
    assert.equal(await page.locator('.place-item').count(),23);
    await page.screenshot({path:screenshot('desktop-home')});

    await t.test('default 2.5D shows every dorm label without overlap',async()=>{
      const audit=()=>page.locator('.map-label--compact').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {name:node.getAttribute('aria-label').replace(/^查看/,''),hidden:node.hidden,x:r.x,y:r.y,width:r.width,height:r.height};}));
      const assertNoOverlap=labels=>{
        const overlaps=[];
        for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){
          const a=labels[i],b=labels[j];
          if(!a.hidden&&!b.hidden&&a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y)overlaps.push([a.name,b.name]);
        }
        assert.deepEqual(overlaps,[]);
      };
      await page.waitForFunction(()=>{const labels=[...document.querySelectorAll('.map-label--compact')];return labels.length===9&&labels.every(label=>!label.hidden);});
      const labels=await audit();
      assert.deepEqual(labels.map(label=>label.name),dormLabels.map(([,name])=>name));
      assertNoOverlap(labels);
      await page.screenshot({path:screenshot('2.5d-default-dorm-labels')});
      await page.locator('#zoom-in').click();
      await page.waitForFunction(()=>[...document.querySelectorAll('.map-label--compact')].every(label=>!label.hidden));
      assertNoOverlap(await audit());
      await page.locator('#reset-map').click();
    });

    await t.test('manual current location drives routes and segment navigation',async()=>{
      await page.locator('#change-location').click();
      await page.locator('#current-location-select').selectOption('dorm1');
      await page.locator('#confirm-location').click();
      assert.match(await page.locator('#current-location-name').innerText(),/一公寓/);
      assert.match(await page.locator('#map-context-text').innerText(),/一公寓/);
      assert.match(await page.locator('#current-location-marker').innerText(),/我在这里 · 一公寓/);
      await page.getByRole('searchbox').fill('食堂');await page.locator('[data-place="dining"]').click();
      await page.locator('#route-to').click();
      assert.equal(await page.locator('#route-start').inputValue(),'dorm1');
      await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-origin-note').innerText(),/一公寓/);
      assert.match(await page.locator('#route-result').innerText(),/由你手动选择的当前位置/);
      assert.equal(await page.locator('#route-navigation').isVisible(),true);
      assert.ok(await page.locator('#fallback-active-route').getAttribute('d'));
      const total=await page.locator('#route-segment-count').innerText();
      assert.equal(await page.locator('#route-previous').isDisabled(),true);
      await page.locator('#route-next').click();
      assert.notEqual(await page.locator('#route-segment-count').innerText(),total);
      await page.screenshot({path:screenshot('current-location-route')});
      await page.locator('#change-location').click();
      await page.locator('#current-location-select').selectOption('eastgate');
      await page.locator('#confirm-location').click();
      assert.equal(await page.locator('#route-start').inputValue(),'eastgate');
      assert.match(await page.locator('#route-segment-count').innerText(),/第 1/);
      await page.locator('#close-route').click();
      await page.locator('[data-place="dining"]').click();
      assert.match(await page.locator('#route-to').innerText(),/查看到这里/);
      await page.locator('#route-from').click();
      assert.equal(await page.locator('#route-start').inputValue(),'dining');
      assert.notEqual(await page.locator('#route-end').inputValue(),'dining');
      assert.equal(await page.locator('#current-location-name').innerText(),'学校东门');
      assert.match(await page.locator('#route-origin-note').innerText(),/当前为手动选择起点/);
      await page.locator('#use-current-location').click();
      await page.locator('#close-route').click();
    });
    await page.getByRole('searchbox').fill('');

    await t.test('search, detail and model selection share place state',async()=>{
      await page.getByRole('searchbox').fill('食堂');
      assert.equal(await page.locator('.place-item').count(),1);
      await page.locator('[data-place="dining"]').click();
      assert.match(await page.locator('#detail-content').innerText(),/软件餐厅/);
      assert.equal(await page.locator('.map-label.selected').innerText(),'软件餐厅');
      assert.match(await page.locator('#detail-content').innerText(),/尚未实地核验/);
      await page.screenshot({path:screenshot('desktop-place')});
    });
    await t.test('route preview retains caveats and rejects unknown accessibility',async()=>{
      await page.locator('#route-to').click();
      assert.equal(await page.locator('#route-start').evaluate(node=>node===document.activeElement),true);
      assert.match(await page.locator('#route-result').innerText(),/当前为模型空间示意/);
      await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/空间路线示意/);
      assert.match(await page.locator('#route-result').innerText(),/非实际导航/);
      await page.screenshot({path:screenshot('desktop-route')});
      await page.locator('[data-preference="accessible"]').click();
      assert.match(await page.locator('#route-result').innerText(),/无法确认无障碍/);
      await page.locator('[data-preference="walk"]').click();
      await page.locator('#route-start').selectOption('gate');await page.locator('#route-end').selectOption('gate');
      assert.equal(await page.locator('#route-start').inputValue(),'gate');
      assert.match(await page.locator('#route-origin-note').innerText(),/当前为手动选择起点/);
      assert.match(await page.locator('#current-location-name').innerText(),/学校东门/);
      await page.locator('#use-current-location').click();
      assert.equal(await page.locator('#route-start').inputValue(),'eastgate');
      assert.match(await page.locator('#route-result').innerText(),/学校东门/);
      await page.locator('#route-end').selectOption('eastgate');await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/起点和终点相同/);
      assert.equal(await page.locator('#map-context-text').innerText(),'当前位置 · 学校东门');
      await page.locator('#route-end').selectOption('gate');
      await page.locator('#route-start').selectOption('gate');await page.locator('#route-end').selectOption('library-sign');await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/仅确认模型标牌/);
      await page.locator('#route-start').selectOption('gymnastics');
      await page.locator('#route-end').selectOption('dining');
      await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/共用一个示意连接点/);
      assert.equal(await page.locator('#route-navigation').isVisible(),false);
      assert.equal(await page.locator('#fallback-route').getAttribute('d'),'');
      await page.locator('#close-route').click();
    });
    await t.test('no search result, local answer sources and grounded map action',async()=>{
      await page.getByRole('searchbox').fill('不存在的火星站');
      assert.match(await page.locator('#place-list').innerText(),/没找到/);
      await page.locator('#ask-no-result').click();
      assert.match(await page.locator('#chat-messages').innerText(),/没有找到可靠答案/);
      await page.locator('#chat-input').fill('笃学楼在哪里？');await page.locator('#chat-send').click();
      assert.match(await page.locator('.chat-message').last().innerText(),/校园模型/);
      assert.match(await page.locator('#assistant-mode').innerText(),/非在线大模型/);
      await page.locator('.chat-message').last().getByRole('button').click();
      assert.match(await page.locator('#detail-content').innerText(),/笃学楼/);
      await page.locator('#close-detail').click();
      await page.locator('#chat-fab').click();
      await page.locator('#chat-input').fill('新生报到需要什么材料？');await page.locator('#chat-send').click();
      assert.match(await page.locator('.chat-message').last().innerText(),/没有已审核/);
      await page.screenshot({path:screenshot('desktop-assistant')});
      await page.locator('#close-chat').click();
    });
    await t.test('roles, locally persisted task completion and clear',async()=>{
      await page.locator('[data-view="journey"]').click();
      await page.locator('[data-step="notice"]').check();
      assert.match(await page.locator('#journey-count').innerText(),/1 \/ 6/);
      await page.reload();await page.locator('#model-loading').waitFor({state:'hidden'});
      await page.locator('[data-view="journey"]').click();
      assert.equal(await page.locator('[data-step="notice"]').isChecked(),true);
      await page.locator('[data-role="parent"]').click();
      assert.match(await page.locator('#journey-title').innerText(),/家长/);
      await page.locator('[data-role="student"]').click();
      await page.locator('#reset-journey').click();
      assert.match(await page.locator('#journey-count').innerText(),/0 \/ 6/);
      await page.locator('[data-view="explore"]').click();
    });
    await t.test('2D fallback, keyboard search and large text remain usable',async()=>{
      await page.locator('#mode-2d').click();
      assert.equal(await page.locator('#map-fallback').isVisible(),true);
      await page.locator('#map-fallback [data-poi="gate"]').focus();await page.keyboard.press('Enter');
      assert.match(await page.locator('#detail-content').innerText(),/校园正门/);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#scene').evaluate(node=>node===document.activeElement),true);
      await page.keyboard.press('/');
      assert.equal(await page.getByRole('searchbox').evaluate(node=>node===document.activeElement),true);
      await page.getByRole('searchbox').fill('');
      await page.locator('#font-button').click();
      assert.equal(await page.locator('#font-button').getAttribute('aria-pressed'),'true');
      await page.locator('#font-button').click();await page.locator('#mode-3d').click();
    });
    await t.test('privacy dialog keeps local controls without offline saving',async()=>{
      await page.locator('#reset-map').click();
      await page.locator('#change-location').click();await page.locator('#current-location-select').selectOption('dorm1');await page.locator('#confirm-location').click();
      await page.locator('#about-button').click();
      assert.equal(await page.locator('#offline-button').count(),0);
      assert.equal(await page.locator('#offline-status').count(),0);
      assert.equal(await page.locator('.source-reference a[href="./assets/vendor/THREE-LICENSE.txt"]').count(),1);
      assert.equal(await page.locator('.source-reference a[href="./assets/fonts/OFL.txt"]').count(),1);
      assert.equal(await page.locator('#clear-local').isVisible(),true);
      await page.screenshot({path:screenshot('privacy-dialog')});
      const registrations=await page.evaluate(async()=>navigator.serviceWorker?(await navigator.serviceWorker.getRegistrations()).length:0);
      assert.equal(registrations,0);
      await page.locator('#clear-local').click();
      assert.match(await page.locator('#local-clear-status').innerText(),/已清空/);
      assert.equal(await page.locator('#current-location-name').innerText(),'请选择你所在的地点');
      assert.equal(await page.locator('#map-context-text').innerText(),'从正门出发，校园就在眼前');
      assert.equal(await page.evaluate(()=>localStorage.getItem('xiang-campus-progress-v1')),null);
      await page.locator('#close-info').click();
      await page.locator('#mode-2d').click();
      assert.equal(await page.locator('#fallback-current-location').isVisible(),false);
      await page.locator('#mode-3d').click();
    });
    await t.test('skip link and modal keyboard scope remain consistent',async()=>{
      await page.locator('[data-view="journey"]').click();
      await page.locator('.skip-link').focus();await page.keyboard.press('Enter');
      assert.equal(await page.getByRole('searchbox').evaluate(node=>node===document.activeElement),true);
      assert.equal(await page.locator('[data-view="explore"]').getAttribute('aria-pressed'),'true');
      await page.locator('[data-view="journey"]').click();await page.locator('#about-button').click();
      assert.equal(await page.locator('#close-info').evaluate(node=>node===document.activeElement),true);
      await page.keyboard.press('/');
      assert.equal(await page.locator('#info-dialog').evaluate(node=>node.open),true);
      assert.equal(await page.locator('[data-view="journey"]').getAttribute('aria-pressed'),'true');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#about-button').evaluate(node=>node===document.activeElement),true);
      await page.locator('[data-view="explore"]').click();
    });
    await t.test('storage failures never report successful clearing',async()=>{
      const writeDenied=await browser.newContext();const writePage=await writeDenied.newPage();writePage.on('pageerror',error=>pageErrors.push(error.message));
      try{
        await writePage.addInitScript(()=>{localStorage.setItem('xiang-campus-progress-v1',JSON.stringify({'student:notice':true}));const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='xiang-campus-progress-v1')throw new DOMException('denied','SecurityError');return original.call(this,key,value);};});
        await writePage.goto(origin);await writePage.locator('#model-loading').waitFor({state:'hidden'});
        await writePage.locator('[data-view="journey"]').click();await writePage.locator('#reset-journey').click();
        assert.match(await writePage.locator('#toast').innerText(),/旧记录可能在刷新后恢复/);
        assert.match(await writePage.evaluate(()=>localStorage.getItem('xiang-campus-progress-v1')),/student:notice/);
      }finally{await writeDenied.close();}
      const deleteDenied=await browser.newContext();const deletePage=await deleteDenied.newPage();deletePage.on('pageerror',error=>pageErrors.push(error.message));
      try{
        await deletePage.addInitScript(()=>{localStorage.setItem('xiang-campus-progress-v1',JSON.stringify({'student:notice':true}));const original=Storage.prototype.removeItem;Storage.prototype.removeItem=function(key){if(key==='xiang-campus-progress-v1')throw new DOMException('denied','SecurityError');return original.call(this,key);};});
        await deletePage.goto(origin);await deletePage.locator('#model-loading').waitFor({state:'hidden'});
        await deletePage.locator('#about-button').click();await deletePage.locator('#clear-local').click();
        assert.match(await deletePage.locator('#local-clear-status').innerText(),/未允许删除任务记录/);
        assert.match(await deletePage.evaluate(()=>localStorage.getItem('xiang-campus-progress-v1')),/student:notice/);
        await deletePage.locator('#close-info').click();await deletePage.locator('[data-view="journey"]').click();
        assert.equal(await deletePage.locator('[data-step="notice"]').isChecked(),true);
      }finally{await deleteDenied.close();}
    });
    await t.test('375px mobile map, search, questions and tabs',async()=>{
      const mobile=await browser.newContext({viewport:{width:375,height:812},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
      const phone=await mobile.newPage();phone.on('pageerror',error=>pageErrors.push(error.message));
      try{
        await phone.goto(origin);await phone.locator('#model-loading').waitFor({state:'hidden'});
        const overflow=await phone.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('body *')].filter(node=>{const r=node.getBoundingClientRect();return r.right>innerWidth+1||r.left < -1;}).slice(0,12).map(node=>({id:node.id,class:typeof node.className==='string'?node.className:'svg',tag:node.tagName,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right}))}));
        assert.ok(overflow.scroll<=overflow.width,JSON.stringify(overflow));
        await phone.screenshot({path:screenshot('mobile-home')});
        await phone.locator('[data-mobile="places"]').click();
        await phone.getByRole('searchbox').fill('一公寓');await phone.locator('[data-place="dorm1"]').click();
        assert.equal(await phone.locator('#detail-panel').isVisible(),true);
        await phone.screenshot({path:screenshot('mobile-place')});
        await phone.locator('#close-detail').click();
        await phone.locator('#change-location').click();await phone.locator('#current-location-select').selectOption('dorm1');await phone.locator('#confirm-location').click();
        await phone.locator('[data-mobile="places"]').click();await phone.getByRole('searchbox').fill('食堂');await phone.locator('[data-place="dining"]').click();await phone.locator('#route-to').click();await phone.locator('#calculate-route').click();
        assert.equal(await phone.locator('#route-start').inputValue(),'dorm1');
        assert.equal(await phone.locator('#route-navigation').isVisible(),true);
        await phone.screenshot({path:screenshot('mobile-route')});await phone.locator('#close-route').click();
        await phone.locator('[data-mobile="journey"]').click();
        assert.equal(await phone.locator('#journey-content').isVisible(),true);
        await phone.screenshot({path:screenshot('mobile-journey')});
        await phone.locator('[data-mobile="assistant"]').click();
        await phone.locator('#chat-input').fill('有没有无障碍路线？');await phone.locator('#chat-send').click();
        assert.match(await phone.locator('.chat-message').last().innerText(),/不能承诺/);
        await phone.screenshot({path:screenshot('mobile-assistant')});
        await phone.locator('#close-chat').click();
        await phone.locator('#change-location').click();await phone.locator('#current-location-select').selectOption('gate');await phone.locator('#confirm-location').click();
        await phone.locator('#mode-2d').click();
        assert.equal(await phone.locator('#fallback-current-location').isVisible(),true);
        assert.match(await phone.locator('#fallback-current-location text').textContent(),/校园正门/);
        await phone.locator('[data-mobile="places"]').click();await phone.getByRole('searchbox').fill('食堂');await phone.locator('[data-place="dining"]').click();await phone.locator('#route-to').click();await phone.locator('#calculate-route').click();await phone.locator('#route-next').click();
        assert.ok(await phone.locator('#fallback-active-route').getAttribute('d'));
        await phone.screenshot({path:screenshot('mobile-route-2d')});await phone.locator('#close-route').click();
        await phone.locator('[data-mobile="map"]').click();
        assert.equal(await phone.locator('#chat-panel').isVisible(),false);
      }finally{await mobile.close();}
    });
    await t.test('mobile semantics, 44px touch targets and narrow large-text layouts',async()=>{
      for(const width of [375,320]){
        const mobile=await browser.newContext({viewport:{width,height:812},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
        const phone=await mobile.newPage();phone.on('pageerror',error=>pageErrors.push(error.message));
        try{
          await phone.goto(origin);await phone.locator('#model-loading').waitFor({state:'hidden'});
          const audit=async()=>{
            const result=await phone.evaluate(()=>({
              width:innerWidth,
              scroll:document.documentElement.scrollWidth,
              small:[...document.querySelectorAll('a,button,input,select,textarea')].filter(el=>{
                const r=el.getBoundingClientRect(),style=getComputedStyle(el);
                return r.width>0&&r.height>0&&style.visibility!=='hidden'&&(r.width<44||r.height<44)&&!el.classList.contains('map-label')&&!el.matches('[data-step]');
              }).map(el=>{const r=el.getBoundingClientRect();return {id:el.id||el.className,width:r.width,height:r.height};}),
              smallLabels:[...document.querySelectorAll('.map-label')].filter(el=>{
                const r=el.getBoundingClientRect();if(el.hidden||r.width===0)return false;
                const hit=getComputedStyle(el,'::before');
                return r.width-parseFloat(hit.left)-parseFloat(hit.right)<44||r.height-parseFloat(hit.top)-parseFloat(hit.bottom)<44;
              }).map(el=>el.getAttribute('aria-label'))
            }));
            assert.ok(result.scroll<=result.width,JSON.stringify(result));
            assert.deepEqual(result.small,[]);
            assert.deepEqual(result.smallLabels,[]);
          };
          await phone.locator('.skip-link').focus();await phone.keyboard.press('Enter');
          assert.equal(await phone.getByRole('searchbox').evaluate(node=>node===document.activeElement),true);
          await phone.locator('[data-mobile="map"]').click();
          await phone.locator('#about-button').click();
          assert.equal(await phone.getByRole('dialog',{name:'一本可走的校园说明书。'}).isVisible(),true);
          await phone.locator('#close-info').click();
          await phone.locator('#font-button').click();await audit();
          await phone.locator('[data-mobile="journey"]').click();
          assert.equal(await phone.locator('[data-mobile="journey"]').getAttribute('aria-pressed'),'true');
          assert.equal(await phone.locator('[data-mobile="map"]').getAttribute('aria-pressed'),'false');
          await phone.locator('[data-step="notice"]').check();
          assert.equal(await phone.locator('#journey-progress').getAttribute('aria-valuenow'),'1');
          assert.match(await phone.locator('#journey-progress').getAttribute('aria-valuetext'),/已完成 1 项/);
          await audit();
          await phone.locator('[data-mobile="assistant"]').click();
          assert.equal(await phone.locator('[data-mobile="assistant"]').getAttribute('aria-pressed'),'true');
          assert.equal(await phone.locator('#chat-fab').getAttribute('aria-expanded'),'true');
          await audit();await phone.locator('#close-chat').click();
          assert.equal(await phone.locator('#chat-fab').getAttribute('aria-expanded'),'false');
          await phone.locator('[data-mobile="places"]').click();
          assert.equal(await phone.locator('#result-count').getAttribute('role'),'status');
          await audit();
          await phone.getByRole('searchbox').fill('食堂');await phone.locator('[data-place="dining"]').click();
          await audit();
          await phone.locator('#route-to').click();await phone.locator('#calculate-route').click();
          assert.match(await phone.locator('#route-result').innerText(),/非实际导航/);
          assert.equal(await phone.locator('#route-navigation>div').getAttribute('aria-live'),'polite');
          await audit();
          await phone.screenshot({path:screenshot(`mobile-${width}-large-route`)});
        }finally{await mobile.close();}
      }
    });
    assert.deepEqual(pageErrors,[]);    assert.deepEqual(consoleErrors.filter(message=>!message.includes('ERR_INTERNET_DISCONNECTED')),[]);
  }finally{await context.close();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('narrow 2.5D keeps every dorm label visible and tappable', {timeout:120000}, async t=>{
  const server=createAppServer({env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    for(const [width,height] of [[390,844],[320,844],[320,667]]){
      await t.test(`${width}x${height} shows nine non-overlapping dorm labels with 44px touch areas`,async()=>{
        const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
        const page=await context.newPage();const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
        try{
          await page.goto(origin);await page.locator('#model-loading').waitFor({state:'hidden'});
          await page.waitForFunction(()=>{const labels=[...document.querySelectorAll('.map-label--compact')];return labels.length===9&&labels.every(label=>!label.hidden);});
          const labels=await page.locator('.map-label--compact').evaluateAll(nodes=>nodes.map(node=>{
            const rect=node.getBoundingClientRect(),before=getComputedStyle(node,'::before');
            return {id:node.dataset.placeId,name:node.getAttribute('aria-label').replace(/^查看/,''),x:rect.x,y:rect.y,width:rect.width,height:rect.height,touchHeight:rect.height+Math.abs(parseFloat(before.top))+Math.abs(parseFloat(before.bottom))};
          }));
          assert.deepEqual(labels.map(label=>label.name),dormLabels.map(([,name])=>name));
          const overlaps=[];
          for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){
            const a=labels[i],b=labels[j];
            if(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y)overlaps.push([a.id,b.id]);
          }
          assert.deepEqual(overlaps,[]);
          assert.ok(labels.every(label=>label.touchHeight>=44),JSON.stringify(labels));
          await page.screenshot({path:screenshot(`2.5d-narrow-dorm-labels-${width}x${height}`)});
          for(const [id,name] of dormLabels){
            const rect=await page.locator(`.map-label[data-place-id="${id}"]`).boundingBox();
            await page.touchscreen.tap(rect.x+rect.width/2,rect.y+rect.height/2);
            assert.equal(await page.locator('#detail-content h2').innerText(),name,id);
            await page.locator('#close-detail').tap();
            await page.locator('#reset-map').tap();
            await page.waitForFunction(()=>[...document.querySelectorAll('.map-label--compact')].every(label=>!label.hidden));
          }
          assert.deepEqual(pageErrors,[]);
        }finally{await context.close();}
      });
    }
  }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('loading fallback and selections made before the GLB are preserved', {timeout:60000}, async t=>{
  const server=createAppServer({env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  const indexRequested=Promise.withResolvers();
  const releaseIndex=Promise.withResolvers();
  const modelRequested=Promise.withResolvers();
  const releaseModel=Promise.withResolvers();
  try{
    await page.route('**/data/model-index.json',async route=>{
      indexRequested.resolve();
      await releaseIndex.promise;
      await route.continue();
    });
    await page.route('**/assets/campus.glb',async route=>{
      modelRequested.resolve();
      await releaseModel.promise;
      await route.continue();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await indexRequested.promise;
    assert.equal(await page.locator('#model-loading').isVisible(),true);
    await page.locator('#loading-fallback').click();
    assert.equal(await page.locator('#model-loading').isVisible(),false);
    assert.equal(await page.locator('#mode-2d').getAttribute('aria-pressed'),'true');

    releaseIndex.resolve();
    await modelRequested.promise;
    await page.locator('[data-place="dorm1"]').click();
    assert.equal(await page.locator('[data-place="dorm1"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('.map-label.selected').getAttribute('aria-label'),'查看一公寓');
    assert.equal(await page.locator('[data-building="dorm1"]').evaluate(node=>node.classList.contains('selected')),true);

    releaseModel.resolve();
    await page.waitForLoadState('networkidle');
    await page.locator('#mode-3d').click();
    assert.equal(await page.locator('#mode-3d').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#scene canvas').isVisible(),true);
    assert.equal(await page.locator('.map-label.selected').getAttribute('aria-label'),'查看一公寓');
    await page.screenshot({path:screenshot('loading-state-replay')});
    assert.deepEqual(pageErrors,[]);
  }finally{
    releaseIndex.resolve();releaseModel.resolve();
    await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  }
});

test('coordinate and GLB failures leave an explicit usable 2D state', {timeout:60000}, async t=>{
  const server=createAppServer({env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const pageErrors=[];
  try{
    const noIndex=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
    noIndex.on('pageerror',error=>pageErrors.push(error.message));
    await noIndex.route('**/data/model-index.json',route=>route.abort('failed'));
    await noIndex.goto(origin);
    await noIndex.locator('#model-loading').waitFor({state:'hidden'});
    assert.equal(await noIndex.locator('#mode-2d').getAttribute('aria-pressed'),'true');
    assert.equal(await noIndex.locator('#map-fallback').isVisible(),true);
    assert.match(await noIndex.locator('#map-fallback').innerText(),/模型坐标暂时无法加载/);
    assert.equal(await noIndex.locator('.place-item').count(),23);
    await noIndex.close();

    const noModel=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
    noModel.on('pageerror',error=>pageErrors.push(error.message));
    await noModel.route('**/assets/campus.glb',route=>route.abort('failed'));
    await noModel.goto(origin);
    await noModel.locator('#map-fallback').waitFor({state:'visible'});
    assert.equal(await noModel.locator('#model-loading').isVisible(),false);
    assert.equal(await noModel.locator('#mode-2d').getAttribute('aria-pressed'),'true');
    await noModel.locator('[data-place="dorm1"]').click();
    assert.match(await noModel.locator('#detail-content').innerText(),/一公寓/);
    await noModel.screenshot({path:screenshot('model-failure-fallback')});
    await noModel.close();
    assert.deepEqual(pageErrors,[]);
  }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('online assistant snapshots context and recovers from malformed responses', {timeout:60000}, async t=>{
  const server=createAppServer({env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'});
  const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
  const requested=Promise.withResolvers();const release=Promise.withResolvers();
  let responseMode='delay';
  try{
    await page.route('**/assets/campus.glb',route=>route.abort('failed'));
    await page.route('**/api/status',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({online:true})}));
    await page.route('**/api/assistant',async route=>{
      if(responseMode==='delay'){
        requested.resolve();await release.promise;await route.abort('failed');return;
      }
      await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({text:'格式损坏的在线回答',sources:[null],actions:[null,{type:'preview_route',from:'gate',to:'dining'}]})});
    });
    await page.goto(origin);
    await page.waitForFunction(()=>document.querySelector('#assistant-mode').textContent.includes('在线 AI'));
    await t.test('failed online requests use the selected place captured at send time',async()=>{
      await page.locator('[data-place="duxue"]').click();await page.locator('#close-detail').click();await page.locator('#chat-fab').click();
      await page.locator('#chat-input').fill('这里有哪些已确认的信息？');await page.locator('#chat-send').click();await requested.promise;
      await page.locator('[data-place="dining"]').click();
      release.resolve();
      await page.waitForFunction(()=>document.querySelector('#chat-messages').lastElementChild.classList.contains('assistant'));
      const reply=page.locator('.chat-message.assistant').last();
      assert.match(await reply.innerText(),/笃学楼/);
      assert.doesNotMatch(await reply.innerText(),/软件餐厅/);
      assert.match(await reply.innerText(),/在线服务不可用/);
      assert.equal(await page.locator('#chat-send').isDisabled(),false);
    });
    await t.test('malformed source entries fall back without page errors or a stuck send button',async()=>{
      await page.locator('#close-detail').click();await page.locator('#chat-fab').click();
      responseMode='malformed';
      const count=await page.locator('#chat-messages .chat-message').count();
      await page.locator('#chat-input').fill('正门到食堂怎么走？');await page.locator('#chat-send').click();
      await page.waitForFunction(expected=>document.querySelectorAll('#chat-messages .chat-message').length>expected,count);
      assert.match(await page.locator('.chat-message.assistant').last().innerText(),/在线服务不可用/);
      assert.match(await page.locator('.chat-message.assistant').last().innerText(),/不是实际导航/);
      assert.equal(await page.locator('#chat-send').isDisabled(),false);
      assert.deepEqual(pageErrors,[]);
    });
  }finally{
    release.resolve();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
  }
});

test('2D panning and tablet/short-viewport accessibility remain usable', {timeout:90000}, async t=>{
  const server=createAppServer({env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    await t.test('2D mouse and touch taps select real POIs while drags do not',async()=>{
      const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
      const page=await context.newPage();const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
      try{
        await page.route('**/assets/campus.glb',route=>route.abort('failed'));
        await page.goto(origin);await page.locator('#model-loading').waitFor({state:'hidden'});await page.locator('#mode-2d').click();
        for(const [id,name] of dormLabels){
          const marker=page.locator(`#map-fallback [data-poi="${id}"]`);
          assert.equal(await marker.count(),1,id);
          assert.equal(await marker.locator('.fallback-label').textContent(),name,id);
          assert.equal(await marker.locator('.fallback-label').isVisible(),true,id);
        }
        await page.screenshot({path:screenshot('2d-pointer-map')});
        for(const [id,name] of dormLabels){
          const dot=await page.locator(`#map-fallback [data-poi="${id}"] .fallback-poi-dot`).boundingBox();
          await page.mouse.click(dot.x+dot.width/2,dot.y+dot.height/2);
          assert.equal(await page.locator('#detail-content h2').innerText(),name,id);
          await page.locator('#close-detail').click();
        }
        const hits=await page.locator('#map-fallback [data-poi]').evaluateAll(nodes=>nodes.map(node=>{const hit=node.querySelector('.fallback-poi-hit'),dot=node.querySelector('.fallback-poi-dot');return {id:node.dataset.poi,hit:[hit.getAttribute('cx'),hit.getAttribute('cy')],dot:[dot.getAttribute('cx'),dot.getAttribute('cy')]};}));
        assert.ok(hits.length>0);
        for(const poi of hits)assert.deepEqual(poi.hit,poi.dot,poi.id);
        for(const id of ['gate','eastgate']){
          const target=await page.locator(`#map-fallback [data-poi="${id}"]`).evaluate(node=>{const dot=node.querySelector('.fallback-poi-dot'),box=dot.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);return {id:node.dataset.poi,name:node.getAttribute('aria-label').replace(/^查看/,''),receivesPointer:Boolean(hit&&node.contains(hit)),blockedBy:hit?.closest('[id],button,article')?.id||hit?.closest('[id],button,article')?.className||hit?.tagName};});
          assert.equal(target.receivesPointer,true,JSON.stringify(target));
          await page.locator(`#map-fallback [data-poi="${id}"] .fallback-poi-dot`).click();
          assert.equal(await page.locator('#detail-content h2').innerText(),target.name);
          await page.screenshot({path:screenshot(`2d-pointer-selection-${id}`)});
          await page.locator('#close-detail').click();
        }
        const host=await page.locator('#map-fallback').boundingBox();
        const x=host.x+host.width/2,y=host.y+host.height/2;
        await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-120,y,{steps:6});await page.mouse.up();
        assert.equal(await page.locator('#detail-panel').isVisible(),false);
        assert.deepEqual(pageErrors,[]);
      }finally{await context.close();}
      for(const width of [390,320]){
        const touchContext=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
        const phone=await touchContext.newPage();const phoneErrors=[];phone.on('pageerror',error=>phoneErrors.push(error.message));
        try{
          await phone.route('**/assets/campus.glb',route=>route.abort('failed'));
          await phone.goto(origin);await phone.locator('#model-loading').waitFor({state:'hidden'});await phone.locator('#mode-2d').click();
          for(const [id,name] of dormLabels){
            const marker=phone.locator(`#map-fallback [data-poi="${id}"]`);
            assert.equal(await marker.locator('.fallback-label').textContent(),name,id);
            assert.equal(await marker.locator('.fallback-label').isVisible(),true,id);
          }
          await phone.screenshot({path:screenshot(`2d-touch-map-${width}`)});
          const dormDot=await phone.locator('#map-fallback [data-poi="dorm9"] .fallback-poi-dot').boundingBox();
          await phone.touchscreen.tap(dormDot.x+dormDot.width/2,dormDot.y+dormDot.height/2);
          assert.equal(await phone.locator('#detail-content h2').innerText(),'九公寓');
          await phone.locator('#close-detail').click();
          for(const id of ['gate','eastgate']){
            const target=await phone.locator(`#map-fallback [data-poi="${id}"]`).evaluate(node=>{const dot=node.querySelector('.fallback-poi-dot'),box=dot.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2),hitCircle=node.querySelector('.fallback-poi-hit'),style=getComputedStyle(hitCircle);return {id:node.dataset.poi,name:node.getAttribute('aria-label').replace(/^查看/,''),receivesPointer:Boolean(hit&&node.contains(hit)),blockedBy:hit?.closest('[id],button,article')?.id||hit?.closest('[id],button,article')?.className||hit?.tagName,hitStroke:style.strokeWidth,vectorEffect:style.vectorEffect};});
            assert.equal(target.receivesPointer,true,JSON.stringify(target));
            assert.equal(target.hitStroke,'44px');
            assert.equal(target.vectorEffect,'non-scaling-stroke');
            await phone.locator(`#map-fallback [data-poi="${id}"] .fallback-poi-dot`).tap();
            assert.equal(await phone.locator('#detail-content h2').innerText(),target.name);
            await phone.screenshot({path:screenshot(`2d-touch-selection-${width}-${id}`)});
            await phone.locator('#close-detail').click();
          }
          await phone.locator('#zoom-in').tap();await phone.locator('#zoom-in').tap();
          const host=await phone.locator('#map-fallback').boundingBox();
          const x=host.x+host.width/2,y=host.y+host.height/2;
          const cdp=await touchContext.newCDPSession(phone);
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
          await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-80,y,id:1}]});
          await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
          assert.equal(await phone.locator('#detail-panel').isVisible(),false);
          assert.notEqual(await phone.locator('#map-fallback svg').evaluate(node=>node.style.transform),'');
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:2}]});
          await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+60,y,id:2}]});
          await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
          assert.equal(await phone.locator('#map-fallback').evaluate(node=>node.classList.contains('is-panning')),false);
          await phone.locator('#reset-map').tap();
          await phone.locator('#map-fallback [data-poi="eastgate"] .fallback-poi-dot').tap();
          assert.equal(await phone.locator('#detail-content h2').innerText(),'学校东门');
          assert.deepEqual(phoneErrors,[]);
        }finally{await touchContext.close();}
      }
    });
    await t.test('zoomed 2D maps can be dragged and keyboard-panned within bounds',async()=>{
      const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
      const page=await context.newPage();const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
      try{
        await page.route('**/assets/campus.glb',route=>route.abort('failed'));
        await page.goto(origin);await page.locator('#model-loading').waitFor({state:'hidden'});
        for(let i=0;i<3;i++)await page.locator('#zoom-in').click();
        const before=await page.evaluate(()=>{
          const host=document.querySelector('#map-fallback').getBoundingClientRect();
          const target=[...document.querySelectorAll('#map-fallback [data-poi]')].map(node=>{const r=node.getBoundingClientRect();return {id:node.dataset.poi,right:r.right,left:r.left,top:r.top,bottom:r.bottom};}).sort((a,b)=>b.right-a.right)[0];
          return {host:{left:host.left,right:host.right,top:host.top,bottom:host.bottom,width:host.width,height:host.height},target};
        });
        assert.ok(before.target.right>before.host.right,JSON.stringify(before));
        const x=before.host.left+before.host.width/2,y=before.host.top+before.host.height/2;
        await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-240,y,{steps:8});await page.mouse.up();
        const after=await page.locator(`#map-fallback [data-poi="${before.target.id}"]`).boundingBox();
        assert.ok(after.x+after.width<=before.host.right+1,JSON.stringify({before,after}));
        assert.notEqual(await page.locator('#map-fallback svg').evaluate(node=>node.style.transform),'');
        await page.screenshot({path:screenshot('2d-panned-map')});
        await page.locator('#reset-map').click();
        for(let i=0;i<2;i++)await page.locator('#zoom-in').click();
        await page.locator('#scene').focus();await page.keyboard.press('ArrowLeft');
        assert.match(await page.locator('#map-fallback svg').evaluate(node=>node.style.transform),/translate\(-/);
        await page.locator('#reset-map').click();
        assert.equal(await page.locator('#map-fallback svg').evaluate(node=>node.style.transform),'');
        assert.deepEqual(pageErrors,[]);
      }finally{await context.close();}
    });
    await t.test('800px coarse-pointer large text keeps controls visible and at least 44px',async()=>{
      const context=await browser.newContext({viewport:{width:800,height:900},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
      const page=await context.newPage();const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
      try{
        await page.route('**/assets/campus.glb',route=>route.abort('failed'));
        await page.goto(origin);await page.locator('#model-loading').waitFor({state:'hidden'});
        assert.equal(await page.locator('#font-button').isVisible(),true);
        await page.locator('#font-button').click();
        const audit=await page.evaluate(()=>({
          width:innerWidth,scroll:document.documentElement.scrollWidth,
          small:[...document.querySelectorAll('a,button,input,select,textarea')].filter(el=>{
            const r=el.getBoundingClientRect(),style=getComputedStyle(el);
            return r.width>0&&r.height>0&&style.visibility!=='hidden'&&(r.width<44||r.height<44)&&!el.classList.contains('map-label')&&!el.matches('[data-step]');
          }).map(el=>{const r=el.getBoundingClientRect();return {id:el.id||el.className,width:r.width,height:r.height};})
        }));
        assert.ok(audit.scroll<=audit.width,JSON.stringify(audit));
        assert.deepEqual(audit.small,[]);
        await page.screenshot({path:screenshot('tablet-large-text')});
        assert.deepEqual(pageErrors,[]);
      }finally{await context.close();}
    });
    await t.test('721px by 500px desktop layouts can scroll to the footer',async()=>{
      const context=await browser.newContext({viewport:{width:721,height:500},reducedMotion:'reduce'});
      const page=await context.newPage();
      try{
        await page.route('**/assets/campus.glb',route=>route.abort('failed'));
        await page.goto(origin);await page.locator('#model-loading').waitFor({state:'hidden'});
        const dimensions=await page.evaluate(()=>({height:innerHeight,scroll:document.documentElement.scrollWidth,width:innerWidth,scrollHeight:document.documentElement.scrollHeight}));
        assert.ok(dimensions.scrollHeight>dimensions.height,JSON.stringify(dimensions));
        assert.ok(dimensions.scroll<=dimensions.width,JSON.stringify(dimensions));
        await page.mouse.move(360,250);await page.mouse.wheel(0,800);
        await page.waitForFunction(()=>window.scrollY>0);
        await page.screenshot({path:screenshot('short-viewport-scroll')});
      }finally{await context.close();}
    });
  }finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
