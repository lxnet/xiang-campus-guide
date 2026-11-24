import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../server.mjs';

const screenshot=name=>fileURLToPath(new URL(`../screenshots/${name}.png`,import.meta.url));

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
      await page.locator('#route-to').click();await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/空间路线示意/);
      assert.match(await page.locator('#route-result').innerText(),/非实际导航/);
      await page.screenshot({path:screenshot('desktop-route')});
      await page.locator('[data-preference="accessible"]').click();
      assert.match(await page.locator('#route-result').innerText(),/无法确认无障碍/);
      await page.locator('[data-preference="walk"]').click();
      await page.locator('#route-start').selectOption('gate');await page.locator('#route-end').selectOption('gate');
      assert.equal(await page.locator('#route-start').inputValue(),'eastgate');
      await page.locator('#use-current-location').click();
      assert.match(await page.locator('#route-result').innerText(),/学校东门/);
      await page.locator('#route-end').selectOption('eastgate');await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/起点和终点相同/);
      await page.locator('#route-end').selectOption('gate');
      await page.locator('#route-start').selectOption('gate');await page.locator('#route-end').selectOption('library-sign');await page.locator('#calculate-route').click();
      assert.match(await page.locator('#route-result').innerText(),/仅确认模型标牌/);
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
      await page.keyboard.press('/');
      assert.equal(await page.getByRole('searchbox').evaluate(node=>node===document.activeElement),true);
      await page.getByRole('searchbox').fill('');
      await page.locator('#font-button').click();
      assert.equal(await page.locator('#font-button').getAttribute('aria-pressed'),'true');
      await page.locator('#font-button').click();await page.locator('#mode-3d').click();
    });
    await t.test('privacy dialog keeps local controls without offline saving',async()=>{
      await page.locator('#about-button').click();
      assert.equal(await page.locator('#offline-button').count(),0);
      assert.equal(await page.locator('#offline-status').count(),0);
      assert.equal(await page.locator('#clear-local').isVisible(),true);
      await page.screenshot({path:screenshot('privacy-dialog')});
      const registrations=await page.evaluate(async()=>navigator.serviceWorker?(await navigator.serviceWorker.getRegistrations()).length:0);
      assert.equal(registrations,0);
      await page.locator('#close-info').click();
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
        assert.match(await phone.locator('#fallback-current-location text').textContent(),/校园正门/);
        await phone.locator('[data-mobile="places"]').click();await phone.getByRole('searchbox').fill('食堂');await phone.locator('[data-place="dining"]').click();await phone.locator('#route-to').click();await phone.locator('#calculate-route').click();await phone.locator('#route-next').click();
        assert.ok(await phone.locator('#fallback-active-route').getAttribute('d'));
        await phone.screenshot({path:screenshot('mobile-route-2d')});await phone.locator('#close-route').click();
        await phone.locator('[data-mobile="map"]').click();
        assert.equal(await phone.locator('#chat-panel').isVisible(),false);
      }finally{await mobile.close();}
    });
    assert.deepEqual(pageErrors,[]);    assert.deepEqual(consoleErrors.filter(message=>!message.includes('ERR_INTERNET_DISCONNECTED')),[]);
  }finally{await context.close();await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
