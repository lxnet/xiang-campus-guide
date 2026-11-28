import { categories, places, bindPlaces, journeys, suggestedQuestions } from '../data/campus.js';
import { icon, hydrateIcons, escapeHtml } from './icons.js';
import { answerQuestion, searchPlaces, validAction } from './knowledge.js';
import { previewRoute } from './routing.js';
import { CampusScene } from './scene.js';

const $ = selector => document.querySelector(selector);
const state = { role:'student', view:'explore', mode:'3d', category:'all', query:'', selected:null, currentLocation:null, panel:null, preference:'walk', from:'gate', to:'duxue', routeResult:null, routeSegment:0, catalog:[], scene:null, assistantOnline:false, busy:false };
const storageKey='xiang-campus-progress-v1';
let toastTimer;
let progress={};
try { progress=JSON.parse(localStorage.getItem(storageKey)||'{}'); if(!progress||typeof progress!=='object'||Array.isArray(progress))progress={}; } catch { progress={}; }
function notify(text) {
  clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;
  toastTimer=setTimeout(()=>{$('#toast').hidden=true;},4300);
}
function saveProgress(failureMessage='浏览器未允许本机存储，本次完成记录不会保留。') {
  try { localStorage.setItem(storageKey,JSON.stringify(progress));return true; } catch { notify(failureMessage);return false; }
}
function activeCatalog() { return state.catalog.length?state.catalog:places; }
function getPlace(id) { return activeCatalog().find(place=>place.id===id); }
function tone(place) { return ['dorm','dining'].includes(place.category)?'living':place.category==='sports'?'sports':''; }
function renderCategories() {
  $('#category-grid').innerHTML=categories.map(category=>`<button class="category ${state.category===category.id?'selected':''}" data-category="${category.id}" aria-pressed="${state.category===category.id}">${icon(category.icon)}<span>${category.label}</span></button>`).join('');
}
function renderPlaces() {
  const results=searchPlaces(state.query,state.category,activeCatalog());
  $('#result-count').textContent=`${results.length} 个地点`;
  $('#place-list-title').textContent=state.query?`“${state.query}”的搜索结果`:state.category==='all'?'认识校园，从这些地方开始':`${categories.find(c=>c.id===state.category).label}地点`;
  $('#clear-filter').hidden=!state.query&&state.category==='all';
  $('#place-list').innerHTML=results.length?results.map(place=>`<button class="place-item ${state.selected===place.id?'active':''}" data-place="${place.id}" aria-pressed="${state.selected===place.id}"><span class="place-icon ${tone(place)}">${icon(place.icon)}</span><span class="place-item-text"><strong>${escapeHtml(place.name)}</strong><small>${escapeHtml(place.zone)}${place.signageOnly?' · 待确认':' · 模型地点'}</small></span>${icon('arrow')}</button>`).join(''):`<div class="empty-state">${icon('search')}<strong>暂时没找到这个地方</strong><p>试试楼名、宿舍编号，或问问校园小向导。<br>没有资料的地点不会凭空标注。</p><button class="text-button" id="ask-no-result">把问题交给小向导 ${icon('arrow')}</button></div>`;
}
function setCategory(category, restoreFocus=false) {
  state.category=category;state.query='';$('#place-search').value='';
  renderCategories();renderPlaces();state.scene?.setFilter(category);
  if(restoreFocus)$(`#category-grid [data-category="${category}"]`)?.focus({preventScroll:true});
}
function setPanel(panel) {
  state.panel=panel;
  $('#detail-panel').hidden=panel!=='detail';$('#route-panel').hidden=panel!=='route';$('#chat-panel').hidden=panel!=='chat';
  $('#welcome-card').hidden=Boolean(panel)||state.view==='journey';
  $('#chat-fab').hidden=panel==='chat';
  $('#chat-fab').setAttribute('aria-expanded',String(panel==='chat'));
  if(panel==='route')closeLocationPicker();
  if(panel) document.body.classList.remove('mobile-sheet');
}
function currentPlace() { return state.currentLocation?getPlace(state.currentLocation):null; }
function updateLocationControls() {
  const place=currentPlace();
  $('#current-location-name').textContent=place?.name||'请选择你所在的地点';
  $('#change-location').classList.toggle('has-location',Boolean(place));
  $('#change-location').setAttribute('aria-expanded',String(!$('#location-picker').hidden));
  $('#use-current-location').hidden=!place;
  $('#route-origin-note').textContent=place&&state.from===place.id?`起点已设为手选位置“${place.name}”，不代表实时定位。`:'当前为手动选择起点，不代表实时位置。';
}
function setCurrentLocation(id,{focus=false}={}) {
  const place=getPlace(id);
  if(!place)return;
  state.currentLocation=place.id;state.from=place.id;
  if(state.to===place.id)state.to=place.id==='gate'?'duxue':'gate';
  state.scene?.setCurrentLocation(place.id);
  if(focus)state.scene?.focus(place);
  if(state.panel!=='route')$('#map-context-text').textContent=`当前位置 · ${place.name}`;
  updateLocationControls();
  if($('#route-end').value) {
    $('#route-end').value=state.to;$('#route-start').value=state.from;
    if(state.panel==='route')calculateRoute();
  }
}
function openLocationPicker() {
  const picker=$('#location-picker');
  if(!picker.hidden)return closeLocationPicker();
  picker.hidden=false;
  $('#current-location-select').value=state.currentLocation||$('#route-start').value;
  $('#change-location').setAttribute('aria-expanded','true');
}
function closeLocationPicker() {
  $('#location-picker').hidden=true;
  $('#change-location').setAttribute('aria-expanded','false');
}
function clearRouteState() {
  state.routeResult=null;state.routeSegment=0;
  state.scene?.showRoute([]);
  $('#route-navigation').hidden=true;
  $('#route-result').replaceChildren();
  $('#map-context-text').textContent=currentPlace()?`当前位置 · ${currentPlace().name}`:'从正门出发，校园就在眼前';
}
function setView(view) {
  state.view=view;
  document.querySelectorAll('[data-view]').forEach(button=>{button.classList.toggle('active',button.dataset.view===view);button.setAttribute('aria-pressed',String(button.dataset.view===view));});
  $('#explore-content').hidden=view!=='explore';$('#journey-content').hidden=view!=='journey';$('#assistant-intro').hidden=view!=='assistant';
  $('.search-box').hidden=view!=='explore';
  if(view==='assistant') {setPanel('chat');}
  else {setPanel(null);clearRouteState();closeLocationPicker();}
  if(view==='journey') renderJourney();
  $('#role-description').textContent=journeys[state.role].description;
}
function selectPlace(id, focus=true) {
  const place=getPlace(id);
  if(!place)return;
  state.selected=id;
  state.scene?.select(id,focus);
  renderPlaces();
  const photo=place.image?`<img src="./assets/images/${place.image}" alt="校园正门参考照片" data-place-photo><span class="picture-caption">附件中的正门参考照片</span><div class="picture-fallback" hidden>${icon(place.icon)}<span>参考照片暂时无法显示</span></div>`:`${icon(place.icon)}<span class="picture-caption">模型名称 · 非实拍图片</span>`;
  $('#detail-content').innerHTML=`<div class="detail-body"><div class="detail-picture">${photo}</div><div class="detail-category">${icon(place.icon)}${escapeHtml(place.zone)}</div><h2>${escapeHtml(place.name)}</h2><span class="tag pending">${place.signageOnly?'仅确认标牌，建筑待核实':'模型已定位 · 业务待核验'}</span><p>${escapeHtml(place.description)}</p><div class="detail-facts"><div class="detail-fact">${icon('pin')}<span>建筑入口</span><strong>尚未实地核验</strong></div><div class="detail-fact">${icon('clock')}<span>开放时间</span><strong>以校方公告为准</strong></div><div class="detail-fact">${icon('shield')}<span>通行信息</span><strong>无障碍信息待采集</strong></div></div><div class="detail-actions"><button class="primary-button" id="route-to">${icon('route')}查看到这里的路线示意</button><button class="secondary-button" id="route-from">${icon('pin')}设为路线起点</button><button class="text-button ask-place" id="ask-place">问问关于这里的信息 ${icon('arrow')}</button></div><p class="detail-source"><strong>信息依据</strong><br>${escapeHtml(place.sourceNote||`原始模型构件：${place.anchor}`)}<br>位置来源于模型，不等于已核实的实际通行入口。</p></div>`;
  const photoNode=$('#detail-content [data-place-photo]');
  photoNode?.addEventListener('error',()=>{photoNode.hidden=true;photoNode.closest('.detail-picture').querySelector('.picture-caption').hidden=true;photoNode.closest('.detail-picture').querySelector('.picture-fallback').hidden=false;});
  $('#route-to').addEventListener('click',()=>{state.to=id;if(state.from===id)state.from=id==='gate'?'duxue':'gate';openRoute();});
  $('#route-from').addEventListener('click',()=>{state.from=id;if(state.to===id)state.to=id==='gate'?'duxue':'gate';openRoute();});
  $('#ask-place').addEventListener('click',()=>{openChat();sendQuestion(`${place.name}有哪些已确认的信息？`);});
  $('#map-context-text').textContent=`正在查看 · ${place.name}`;
  setPanel('detail');
  if(focus) $('#close-detail').focus({preventScroll:true});
}
function openRoute() {
  if(!state.catalog.length){notify('地点坐标尚未加载，请稍后重试。');return;}
  const options=state.catalog.map(place=>`<option value="${place.id}">${escapeHtml(place.name)}</option>`).join('');
  $('#route-start').innerHTML=options;$('#route-end').innerHTML=options;
  $('#current-location-select').innerHTML=`<option value="">请选择校园地点…</option>${options}`;
  $('#current-location-select').value=state.currentLocation||'';
  $('#route-start').value=state.from;$('#route-end').value=state.to;
  updateLocationControls();
  clearRouteState();
  $('#route-result').innerHTML='<div class="route-result-body"><div class="warning-note">当前为模型空间示意，道路、入口和尺度未经核验。预览不代表实际可通行，不显示虚假的距离或到达时间。</div></div>';
  setPanel('route');
  $('#route-start').focus({preventScroll:true});
}
const routeErrors={
  'same-place':'起点和终点相同，请选择另一个地点。',
  'shared-demo-node':'两个地点在模型中共用一个示意连接点，暂无可分段预览的路线。',
  'signage-only':'该地点目前仅确认模型标牌，暂不提供到标牌本身的路线示意；目的建筑请直接选择对应楼栋。',
  'accessibility-unverified':'暂时无法确认无障碍路线。台阶、坡度、净宽和电梯状态尚未核验，不能把未知路段当作无障碍通道。',
  'no-route':'当前没有连通的路线资料，请选择其他地点或向校方确认。'
};
function calculateRoute() {
  state.from=$('#route-start').value;state.to=$('#route-end').value;
  const from=getPlace(state.from),to=getPlace(state.to);
  const result=previewRoute(from,to,state.preference);
  clearRouteState();
  updateLocationControls();
  if(!result.ok){$('#route-result').innerHTML=`<div class="route-result-body"><div class="warning-note">${escapeHtml(routeErrors[result.reason]||'路线信息不可用，请重新选择地点。')}</div></div>`;return;}
  state.routeResult=result;state.routeSegment=0;
  state.scene?.reset();state.scene?.showRoute(result.nodes,state.routeSegment);
  const descriptions=[
    { title:`${from.name}附近的示意起点`, text:state.from===state.currentLocation?'由你手动选择的当前位置，不代表实时定位。':'由你手动选择，不代表实时位置。' },
    { title:`沿模型中的 ${result.edges.length} 段示意连接预览`, text:state.preference==='luggage'?'行李友好偏好已选，但路段台阶信息未知，当前不承诺避开台阶。':'路径展示空间连接思路，道路通行性未经实地核验。' },
    { title:`${to.name}附近的示意终点`, text:'并非已确认的建筑入口，请勿按此进行实际导航。' }
  ];
  $('#route-result').innerHTML=`<div class="route-result-body"><div class="route-summary"><strong>空间路线示意</strong><span>非实际导航</span></div><div class="warning-note">无实测距离、预计时间或通行承诺。实际路线请依据校方信息与现场标识。</div>${descriptions.map((step,i)=>`<div class="route-step"><span class="step-number">${i+1}</span><div><strong>${escapeHtml(step.title)}</strong><p>${escapeHtml(step.text)}</p></div></div>`).join('')}<button class="secondary-button" id="see-route-target">查看目的地资料 ${icon('arrow')}</button></div>`;
  $('#see-route-target').addEventListener('click',()=>selectPlace(to.id));
  $('#route-navigation').hidden=false;
  renderRouteSegment();
  $('#map-context-text').textContent=`${from.name} → ${to.name} · 示意路线`;
}
function routeNodeName(node) {
  const place=activeCatalog().find(item=>item.id===node.id&&!item.signageOnly);
  return place?.name||`模型中的连接点 ${node.id}`;
}
function renderRouteSegment() {
  const result=state.routeResult;
  if(!result)return;
  const segment=state.routeSegment;
  $('#route-segment-count').textContent=`第 ${segment+1} / ${result.edges.length} 段`;
  $('#route-segment-note').textContent=`${routeNodeName(result.nodes[segment])} → ${routeNodeName(result.nodes[segment+1])}`;
  $('#route-previous').disabled=segment===0;
  $('#route-next').disabled=segment===result.edges.length-1;
  state.scene?.showRoute(result.nodes,segment);
}
function moveRouteSegment(delta) {
  if(!state.routeResult)return;
  state.routeSegment=Math.max(0,Math.min(state.routeResult.edges.length-1,state.routeSegment+delta));
  renderRouteSegment();
}
function renderJourney() {
  const journey=journeys[state.role];
  const completed=journey.steps.filter(step=>progress[`${state.role}:${step.id}`]===true).length;
  $('#journey-title').textContent=journey.title;$('#journey-count').textContent=`${completed} / ${journey.steps.length}`;
  $('#journey-progress').setAttribute('aria-valuenow',String(completed));
  $('#journey-progress').setAttribute('aria-valuemax',String(journey.steps.length));
  $('#journey-progress').setAttribute('aria-valuetext',`已完成 ${completed} 项，共 ${journey.steps.length} 项`);
  $('#journey-progress-bar').style.width=`${completed/journey.steps.length*100}%`;
  $('#journey-steps').innerHTML=journey.steps.map((step,i)=>{const done=progress[`${state.role}:${step.id}`]===true;return `<div class="journey-step ${done?'done':''}"><input type="checkbox" id="step-${i}" data-step="${step.id}" ${done?'checked':''} aria-label="标记${escapeHtml(step.title)}完成"><div><label for="step-${i}">${escapeHtml(step.title)}</label><p>${escapeHtml(step.text)}</p><button class="text-button" data-journey-action="${i}">${step.question?'查看资料状态':step.category?'查看相关地点':'在地图中查看'} ${icon('arrow')}</button></div></div>`;}).join('');
}
function openChat() {
  setPanel('chat');
  $('#chat-input').focus({preventScroll:true});
  updateMobile('assistant');
}
function addMessage(role,text,sources=[],actions=[],mode='local') {
  const node=document.createElement('div');node.className=`chat-message ${role}`;
  const label=document.createElement('span');label.className='message-label';label.textContent=role==='user'?'你':mode==='online'?'小向导 · 在线 AI / 已检索资料':mode==='fallback'?'小向导 · 在线服务不可用，已回退本地资料':'小向导 · 本地资料';
  const bubble=document.createElement('div');bubble.className='message-bubble';bubble.textContent=text;
  node.append(label,bubble);
  if(sources.length){const sourceBox=document.createElement('div');sourceBox.className='message-sources';sourceBox.textContent=`依据：${sources.map(s=>`${s.title}（${s.status}）`).join('；')}`;bubble.append(sourceBox);}
  const valid=actions.filter(validAction);
  if(valid.length){const actionsBox=document.createElement('div');actionsBox.className='message-actions';for(const action of valid){const button=document.createElement('button');button.textContent=action.label||'查看地图';button.addEventListener('click',()=>{if(action.type==='focus_poi')selectPlace(action.poiId);else{state.from=action.from;state.to=action.to;if(action.from===state.currentLocation)setCurrentLocation(action.from);openRoute();calculateRoute();}});actionsBox.append(button);}node.append(actionsBox);}
  $('#chat-messages').append(node);$('#chat-messages').scrollTop=$('#chat-messages').scrollHeight;
}
function welcomeChat() {
  $('#chat-messages').replaceChildren();
  addMessage('assistant','你好，初来乍到也没关系。\n告诉我你想去哪儿，或想了解哪件事。\n\n当前可查询模型中的地点；报到、开放时间和实际通行信息还需要校方核验。');
}
async function sendQuestion(raw) {
  const message=String(raw).trim().slice(0,500);
  if(!message||state.busy)return;
  const selectedPoiId=state.selected;
  state.busy=true;$('#chat-send').disabled=true;
  $('#chat-input').value='';addMessage('user',message);
  try {
    if(state.assistantOnline){
      const response=await fetch('./api/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,selectedPoiId}),signal:AbortSignal.timeout(20000)});
      if(!response.ok)throw new Error('assistant-unavailable');
      const data=await response.json();
      const validSources=Array.isArray(data.sources)&&data.sources.every(source=>source&&typeof source==='object'&&typeof source.title==='string'&&typeof source.status==='string');
      const validActions=Array.isArray(data.actions)&&data.actions.every(action=>action&&typeof action==='object'&&!Array.isArray(action));
      if(typeof data.text!=='string'||!data.text.trim()||!validSources||!validActions)throw new Error('invalid-answer');
      addMessage('assistant',data.text,data.sources,data.actions,'online');
    }else{
      const answer=answerQuestion(message,selectedPoiId);
      addMessage('assistant',answer.text,answer.sources,answer.actions,answer.mode);
    }
  }catch{
    const answer=answerQuestion(message,selectedPoiId);
    addMessage('assistant',answer.text,answer.sources,answer.actions,'fallback');
  }finally{
    state.busy=false;$('#chat-send').disabled=false;
  }
}
function updateMobile(view) {document.querySelectorAll('[data-mobile]').forEach(button=>{const active=button.dataset.mobile===view;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});}
function mobileView(view) {
  updateMobile(view);
  if(view==='map'){document.body.classList.remove('mobile-sheet');setPanel(null);state.scene?.resize();}
  if(view==='places'){setView('explore');document.body.classList.add('mobile-sheet');$('#place-search').focus({preventScroll:true});}
  if(view==='journey'){setView('journey');document.body.classList.add('mobile-sheet');}
  if(view==='assistant'){document.body.classList.remove('mobile-sheet');setView('assistant');openChat();}
  if(view==='map'&&currentPlace())$('#map-context-text').textContent=`当前位置 · ${currentPlace().name}`;
}
function setMode(mode) {
  state.mode=mode;
  state.scene?.setMode(mode);
  if(mode==='2d')$('#model-loading').hidden=true;
  $('#mode-3d').classList.toggle('selected',mode==='3d');$('#mode-2d').classList.toggle('selected',mode==='2d');
  $('#mode-3d').setAttribute('aria-pressed',String(mode==='3d'));$('#mode-2d').setAttribute('aria-pressed',String(mode==='2d'));
  $('#rotate-map').disabled=mode==='2d';
  $('#scene-subtitle').textContent=mode==='2d'?'模型位置平面图 · 道路仅为示意':'把陌生的地方，变成下一站';
}
function openInfo(){$('#local-clear-status').textContent='';if(!$('#info-dialog').open)$('#info-dialog').showModal();}
function bindEvents() {
  $('.skip-link').addEventListener('click',event=>{event.preventDefault();if(matchMedia('(max-width:720px)').matches)mobileView('places');else{setView('explore');$('#place-search').focus({preventScroll:true});}});
  document.querySelectorAll('[data-view]').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.view)));
  document.querySelectorAll('[data-role]').forEach(button=>button.addEventListener('click',()=>{
    state.role=button.dataset.role;document.querySelectorAll('[data-role]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});
    $('#role-description').textContent=journeys[state.role].description;renderJourney();
    if(state.view==='journey')notify(`已切换为${journeys[state.role].title}`);
  }));
  $('#place-search').addEventListener('input',event=>{state.query=event.target.value.trim();renderPlaces();});
  $('#search-form').addEventListener('submit',event=>{event.preventDefault();const first=searchPlaces(state.query,state.category,activeCatalog())[0];if(first)selectPlace(first.id);});
  $('#category-grid').addEventListener('click',event=>{const target=event.target.closest('[data-category]');if(target)setCategory(target.dataset.category,true);});
  $('#clear-filter').addEventListener('click',()=>setCategory('all'));
  $('#place-list').addEventListener('click',event=>{const target=event.target.closest('[data-place]');if(target)selectPlace(target.dataset.place);if(event.target.closest('#ask-no-result')){openChat();sendQuestion(state.query);}});
  $('#close-detail').addEventListener('click',()=>{setPanel(null);updateMobile('map');$('#scene').focus({preventScroll:true});});
  $('#close-route').addEventListener('click',()=>{setPanel(null);clearRouteState();updateLocationControls();updateMobile('map');$('#map-context-text').textContent=currentPlace()?`当前位置 · ${currentPlace().name}`:'从正门出发，校园就在眼前';$('#scene').focus({preventScroll:true});});
  $('#close-chat').addEventListener('click',()=>{setPanel(null);updateMobile('map');$('#chat-fab').focus({preventScroll:true});});
  $('#chat-fab').addEventListener('click',openChat);
  $('#chat-form').addEventListener('submit',event=>{event.preventDefault();sendQuestion($('#chat-input').value);});
  $('#chat-input').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();sendQuestion(event.target.value);}});
  $('#clear-chat').addEventListener('click',()=>{if(state.busy){notify('请等当前回答完成后再清空。');return;}welcomeChat();});
  $('#change-location').addEventListener('click',openLocationPicker);
  $('#confirm-location').addEventListener('click',()=>{const id=$('#current-location-select').value;if(!id){notify('请先选择靠近你的校园地点。');$('#current-location-select').focus();return;}setCurrentLocation(id,{focus:true});closeLocationPicker();notify(`当前位置已设为${currentPlace().name}，路线起点已联动。`);$('#change-location').focus({preventScroll:true});});
  document.addEventListener('click',event=>{if(!event.target.closest('.current-location-control'))closeLocationPicker();});
  $('#use-current-location').addEventListener('click',()=>{if(currentPlace()){setCurrentLocation(state.currentLocation);calculateRoute();}});
  $('#route-previous').addEventListener('click',()=>moveRouteSegment(-1));
  $('#route-next').addEventListener('click',()=>moveRouteSegment(1));
  $('#calculate-route').addEventListener('click',calculateRoute);
  $('#route-start').addEventListener('change',()=>{state.from=$('#route-start').value;clearRouteState();updateLocationControls();});
  $('#route-end').addEventListener('change',()=>{state.to=$('#route-end').value;clearRouteState();updateLocationControls();});
  $('#swap-route').addEventListener('click',()=>{const from=$('#route-start').value;$('#route-start').value=$('#route-end').value;$('#route-end').value=from;state.from=$('#route-start').value;state.to=$('#route-end').value;clearRouteState();updateLocationControls();});
  document.querySelectorAll('[data-preference]').forEach(button=>button.addEventListener('click',()=>{state.preference=button.dataset.preference;document.querySelectorAll('[data-preference]').forEach(b=>{b.classList.toggle('selected',b===button);b.setAttribute('aria-pressed',String(b===button));});calculateRoute();}));
  $('#start-journey').addEventListener('click',()=>{setView('journey');if(matchMedia('(max-width:720px)').matches)mobileView('journey');});
  $('#journey-steps').addEventListener('change',event=>{const input=event.target.closest('[data-step]');if(input){progress[`${state.role}:${input.dataset.step}`]=input.checked;saveProgress();renderJourney();$(`[data-step="${input.dataset.step}"]`)?.focus({preventScroll:true});}});
  $('#journey-steps').addEventListener('click',event=>{const action=event.target.closest('[data-journey-action]');if(!action)return;const step=journeys[state.role].steps[Number(action.dataset.journeyAction)];if(step.poiId)selectPlace(step.poiId);if(step.category){setView('explore');setCategory(step.category);if(matchMedia('(max-width:720px)').matches)mobileView('places');}if(step.question){openChat();sendQuestion(step.question);}});
  $('#reset-journey').addEventListener('click',()=>{for(const key of Object.keys(progress))if(key.startsWith(`${state.role}:`))delete progress[key];const saved=saveProgress('清空失败：浏览器存储未更新，旧记录可能在刷新后恢复。');renderJourney();if(saved)notify('当前身份的完成记录已清空。');});
  document.querySelectorAll('[data-mobile]').forEach(button=>button.addEventListener('click',()=>mobileView(button.dataset.mobile)));
  $('#font-button').addEventListener('click',()=>{const enabled=document.body.classList.toggle('large-text');$('#font-button').setAttribute('aria-pressed',String(enabled));$('#font-button').setAttribute('aria-label',enabled?'关闭大字模式':'开启大字模式');state.scene?.render();});
  for(const selector of ['#about-button','#data-button','#map-help','#connection-status'])$(selector).addEventListener('click',openInfo);
  $('#close-info').addEventListener('click',()=>$('#info-dialog').close());
  $('#info-dialog').addEventListener('click',event=>{if(event.target===$('#info-dialog')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
  $('#clear-local').addEventListener('click',()=>{
    let storageCleared=true;
    try{localStorage.removeItem(storageKey);}catch{storageCleared=false;}
    if(storageCleared)progress={};
    state.currentLocation=null;state.scene?.setCurrentLocation(null);
    renderJourney();updateLocationControls();$('#current-location-select').value='';
    if(state.panel==='route'&&state.routeResult)calculateRoute();
    else $('#map-context-text').textContent=state.selected?`正在查看 · ${getPlace(state.selected).name}`:'从正门出发，校园就在眼前';
    $('#local-clear-status').textContent=storageCleared?'本机任务记录与当前位置已清空。':'当前位置已清空，但浏览器未允许删除任务记录；请在浏览器设置中清除本站数据。';
  });
  $('#mode-3d').addEventListener('click',()=>{if(!state.scene?.modelReady){notify('3D 模型暂不可用，先使用平面地图。');return;}setMode('3d');});
  $('#mode-2d').addEventListener('click',()=>setMode('2d'));
  $('#loading-fallback').addEventListener('click',()=>setMode('2d'));
  $('#zoom-in').addEventListener('click',()=>state.scene?.zoom(1.2));$('#zoom-out').addEventListener('click',()=>state.scene?.zoom(1/1.2));
  $('#rotate-map').addEventListener('click',()=>state.scene?.rotate());
  $('#reset-map').addEventListener('click',()=>{state.scene?.reset();state.scene?.select(null,false);state.selected=null;renderPlaces();clearRouteState();$('#map-context-text').textContent=currentPlace()?`当前位置 · ${currentPlace().name}`:'从正门出发，校园就在眼前';setPanel(null);updateLocationControls();});
  document.addEventListener('keydown',event=>{
    if($('#info-dialog').open)return;
    if(event.key==='Escape'&&!$('#location-picker').hidden){closeLocationPicker();$('#change-location').focus({preventScroll:true});return;}
    if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){event.preventDefault();setView('explore');if(matchMedia('(max-width:720px)').matches)mobileView('places');$('#place-search').focus();}
    if(event.key==='Escape'){const panel=state.panel;setPanel(null);clearRouteState();document.body.classList.remove('mobile-sheet');updateMobile('map');if(panel==='chat')$('#chat-fab').focus({preventScroll:true});else if(panel)$('#scene').focus({preventScroll:true});}
  });
  window.addEventListener('online',()=>{$('#connection-status').textContent='本地资源 · 无需登录';});window.addEventListener('offline',()=>{$('#connection-status').textContent='网络已断开 · 在线问答不可用';notify('当前已离线，已加载的模型与资料仍可使用。');});
}
async function init() {
  hydrateIcons();renderCategories();renderPlaces();renderJourney();welcomeChat();bindEvents();
  $('#sidebar-questions').innerHTML=suggestedQuestions.map(q=>`<button data-question="${escapeHtml(q)}">${escapeHtml(q)}${icon('arrow')}</button>`).join('');
  $('#chat-suggestions').innerHTML=suggestedQuestions.slice(0,3).map(q=>`<button data-question="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join('');
  document.querySelectorAll('[data-question]').forEach(button=>button.addEventListener('click',()=>{openChat();sendQuestion(button.dataset.question);}));
  try {
    const response=await fetch('./data/model-index.json');if(!response.ok)throw new Error('model-index-unavailable');
    const index=await response.json();state.catalog=bindPlaces(index);renderPlaces();
    $('#current-location-select').innerHTML=`<option value="">请选择校园地点…</option>${state.catalog.map(place=>`<option value="${place.id}">${escapeHtml(place.name)}</option>`).join('')}`;
    state.scene=new CampusScene($('#scene'),state.catalog,index,selectPlace,(status,message)=>{if(status==='fallback'){setMode('2d');notify(message);}});
    state.scene.select(state.selected,false);
    state.scene.setCurrentLocation(state.currentLocation);
    state.scene.setFilter(state.category);
    state.scene.setMode(state.mode);
    if(state.routeResult)state.scene.showRoute(state.routeResult.nodes,state.routeSegment);
    state.scene.init();
  }catch{
    setMode('2d');
    $('#scene-labels').hidden=true;
    $('#map-fallback').hidden=false;
    $('#map-fallback').innerHTML=`<div class="empty-state">${icon('map')}<strong>模型坐标暂时无法加载</strong><p>地点文字资料仍可查阅。请确认通过本地服务器或网站打开。</p></div>`;
    $('#scene-subtitle').textContent='模型坐标加载失败，地点文字资料仍可查阅';notify('模型坐标未加载，请确认通过本地服务器或网站打开。');
  }
  try{const response=await fetch('./api/status',{signal:AbortSignal.timeout(2500)});if(response.ok){const status=await response.json();state.assistantOnline=status.online===true;$('#assistant-mode').textContent=state.assistantOnline?'在线 AI · 依据已检索资料回答':'本地知识检索 · 非在线大模型';}}catch{}
}
init();
