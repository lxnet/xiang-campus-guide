import { places, knowledge } from '../data/campus.js';

const normalize = text => String(text).toLowerCase().replace(/[\s·._-]/g, '');
export function searchPlaces(query, category = 'all', catalog = places) {
  const q = normalize(query);
  return catalog.filter(p => category === 'all' || p.category === category).map(place => {
    const name = normalize(place.name);
    const aliases = place.aliases.map(normalize);
    let score = !q ? 1 : name === q ? 100 : aliases.includes(q) ? 90 : name.includes(q) ? 75 : aliases.some(a => a.includes(q)) ? 60 : q.includes(name) ? 85 : aliases.some(a => q.includes(a)) ? 45 : 0;
    if (!score && q.length > 1 && [...q].every(c => name.includes(c))) score = 20;
    return { place, score };
  }).filter(row => row.score > 0).sort((a,b) => b.score-a.score || a.place.priority-b.place.priority).map(row => row.place);
}
function source(id) {
  const doc = knowledge.find(item => item.id === id);
  return { id: doc.id, title: doc.title, source: doc.source, status: doc.status };
}
function response(text, ids, actions = []) {
  return { text, sources: ids.map(source), actions, mode: 'local' };
}
export function validAction(action) {
  if (!action || typeof action !== 'object') return false;
  const has = id => places.some(p => p.id === id);
  if (action.type === 'focus_poi') return has(action.poiId);
  if (action.type === 'preview_route') return has(action.from) && has(action.to) && action.from !== action.to;
  return false;
}
function routeMentions(query) {
  const normalized = normalize(query);
  const mentions = [];
  for (const place of places) {
    for (const name of new Set([place.name, ...place.aliases].map(normalize).filter(Boolean))) {
      let start = normalized.indexOf(name);
      while (start !== -1) {
        mentions.push({ place, start, end: start + name.length });
        start = normalized.indexOf(name, start + 1);
      }
    }
  }
  // A specific name such as 一公寓 takes precedence over 公寓 inside it.
  mentions.sort((a,b) => a.start-b.start || b.end-a.end);
  const specific = new Set();
  let covering = { start:-1, end:-1 };
  for (const mention of mentions) {
    if (mention.end < covering.end || (mention.end === covering.end && mention.start > covering.start)) continue;
    specific.add(mention.place);
    covering = mention;
  }
  return [...specific];
}
export function answerQuestion(input, selectedPoiId = null) {
  const query = String(input).trim().slice(0, 500);
  if (!query) return response('可以问我楼名、路线或办事资料。我会区分模型里已看到的信息和仍待核验的事项。', ['model-source']);
  const contextual = /这里|这栋|它|这个地方/.test(query) && selectedPoiId ? places.find(p => p.id === selectedPoiId) : null;
  const matched = searchPlaces(query);
  const matches = contextual ? [contextual, ...matched.filter(p => p.id !== contextual.id)] : matched;
  const accessDoc = knowledge.find(k => k.id === 'access');
  if (accessDoc.keywords.some(k => query.includes(k))) return response(accessDoc.text, ['access'], matches.slice(0,2).map(p => ({ type: 'focus_poi', poiId:p.id, label:`查看${p.name}` })));
  for (const id of ['arrival','visitor','facilities','hours','privacy']) {
    const doc = knowledge.find(k => k.id === id);
    if (doc.keywords.some(k => query.toLowerCase().includes(k.toLowerCase()))) return response((contextual ? `${contextual.name}：` : '') + doc.text, [id], matches.slice(0,2).map(p => ({ type:'focus_poi', poiId:p.id, label:`查看${p.name}` })));
  }
  if (/怎么走|怎么去|路线|导航|从.+[到去]/.test(query)) {
    const exactMentions = routeMentions(query);
    const [from, to] = exactMentions;
    if (exactMentions.length > 2 || (!to && matches.length > 1)) return response('找到了多个可能的地点。请明确起点和具体楼栋，例如“从正门到一公寓”。同名或同类地点不会替你随意选择。', ['model-source'], matches.slice(0,4).map(p => ({ type:'focus_poi', poiId:p.id, label:p.name })));
    if (from && to && !from.signageOnly && !to.signageOnly) return response(`可以打开路线面板，查看“${from.name} → ${to.name}”是否有可用的模型空间示意。\n\n道路连通和入口尚未实地核验，这不是实际导航，不提供米数、步行时间或通行承诺。`, ['model-source','access'], [{ type:'preview_route', from:from.id, to:to.id, label:'打开路线示意' }]);
    return response('请再告诉我出发地和具体目的地。当前只提供模型空间路线示意，实际入口与可通行性仍待核验。', ['model-source'], matches.slice(0,2).map(p => ({ type:'focus_poi', poiId:p.id, label:`查看${p.name}` })));
  }
  if (matches.length) {
    if (matches.length === 1 || contextual || matches[0].name === query) {
      const place = matches[0];
      return response(`${place.name}\n${place.description}\n\n点击下方卡片可在地图中查看。`, ['model-source'], [{ type:'focus_poi', poiId:place.id, label:`在地图中查看${place.name}` }]);
    }
    return response(`找到 ${matches.length} 个相关地点：${matches.slice(0,5).map(p => p.name).join('、')}。请选择具体地点查看位置；分类源于模型命名，实际用途待核实。`, ['model-source'], matches.slice(0,5).map(p => ({ type:'focus_poi', poiId:p.id, label:p.name })));
  }
  if (/你好|您好|帮助|能做什么/.test(query)) return response('你好，我是校园小向导。可以帮你找模型中的楼、宿舍和食堂，预览空间路线，也会说明当前缺少哪些官方资料。\n试试问：“笃学楼在哪里？”', ['model-source']);
  return response('现有资料里没有找到可靠答案，不能替学校猜测。你可以换一个楼名、用途或具体问题；报到与通行信息请以校方当期公告为准。', ['model-source','arrival']);
}
