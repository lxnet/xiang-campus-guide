import { places, knowledge } from '../data/campus.js';

const normalize = text => String(text).toLowerCase().replace(/[\s·._-]/g, '');
function aliasCounts(catalog) {
  const counts = new Map();
  for (const place of catalog) for (const alias of new Set(place.aliases.map(normalize))) {
    counts.set(alias, (counts.get(alias) || 0) + 1);
  }
  return counts;
}
export function searchPlaces(query, category = 'all', catalog = places) {
  const q = normalize(query);
  const filtered = catalog.filter(place => category === 'all' || place.category === category);
  const counts = aliasCounts(filtered);
  return filtered.map(place => {
    const name = normalize(place.name);
    const aliases = [...new Set(place.aliases.map(normalize))];
    let score = !q ? 1 : 0;
    if (q) {
      if (name === q) score = 100;
      else if (aliases.some(alias => alias === q && counts.get(alias) === 1)) score = 94;
      else if (aliases.includes(q)) score = 10;
      else if (q.includes(name)) score = 88;
      else if (name.includes(q)) score = 78;
      else if (aliases.some(alias => alias.includes(q) && counts.get(alias) === 1)) score = 70;
      else {
        const included = aliases.filter(alias => q.includes(alias));
        if (included.length) score = Math.max(...included.map(alias => counts.get(alias) === 1 ? 72 + Math.min(alias.length, 12) : 20));
      }
      if (!score && q.length > 1 && [...q].every(character => name.includes(character))) score = 18;
    }
    return { place, score };
  }).filter(row => row.score > 0).sort((left, right) => right.score - left.score || left.place.priority - right.place.priority).map(row => row.place);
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
  const has = id => places.some(place => place.id === id);
  if (action.type === 'focus_poi') return has(action.poiId);
  if (action.type === 'preview_route') {
    const from = places.find(place => place.id === action.from);
    const to = places.find(place => place.id === action.to);
    return Boolean(from && to && from.id !== to.id && !from.signageOnly && !to.signageOnly);
  }
  return false;
}
function placeMentions(query, catalog = places) {
  const normalized = normalize(query);
  const counts = aliasCounts(catalog);
  const mentions = [];
  for (const place of catalog) {
    for (const label of new Set([place.name, ...place.aliases].map(normalize).filter(Boolean))) {
      const specific = label === normalize(place.name) || counts.get(label) === 1;
      let start = normalized.indexOf(label);
      while (start !== -1) {
        mentions.push({ place, start, end: start + label.length, specific });
        start = normalized.indexOf(label, start + 1);
      }
    }
  }
  return mentions.filter(mention => !mentions.some(other =>
    other !== mention && other.start <= mention.start && other.end >= mention.end &&
    (other.end - other.start > mention.end - mention.start || (other.specific && !mention.specific))
  )).sort((left, right) => left.start - right.start || right.end - left.end);
}
function routeMentions(query) {
  return [...new Set(placeMentions(query).map(mention => mention.place))];
}
function bestPlaceIn(text) {
  const matches = routeMentions(text);
  return matches.length === 1 ? matches[0] : null;
}
function routeEndpoints(query) {
  const normalized = normalize(query);
  let match = normalized.match(/从(.+?)(?:前往|到|去|至)(.+?)(?:$|[，,。？?！!]|怎么|如何|路线|导航|再|然后|接着|之后)/);
  if (match) {
    const from = bestPlaceIn(match[1]), to = bestPlaceIn(match[2]);
    if (from && to) return [from, to];
  }
  match = normalized.match(/(?:去|前往)(.+?)[，,]从(.+?)(?:$|怎么|如何)/);
  if (match) {
    const from = bestPlaceIn(match[2]), to = bestPlaceIn(match[1]);
    if (from && to) return [from, to];
  }
  match = normalized.match(/(?:^|[，,])(.+?)(?:前往|到|去|至)(.+?)(?:$|怎么|如何|路线|导航|[，,。？?！!])/);
  if (!match) return [];
  const from = bestPlaceIn(match[1]), to = bestPlaceIn(match[2]);
  return from && to ? [from, to] : [];
}
function focusActions(matches, limit = 4) {
  return matches.slice(0, limit).map(place => ({ type: 'focus_poi', poiId: place.id, label: place.name }));
}
export function hasContextualReference(query) {
  return /这里|这栋|这个地方|(?<!其)它(?!他|们)/.test(String(query));
}
export function asksForModelProvenance(query) {
  return /(?:模型|学校|校园|地点|楼栋?|建筑).*(?:来源|来自)|(?:来源|来自).*(?:模型|学校|校园|地点|楼栋?|建筑)|(?:这些|校园)?地点.*数据/.test(String(query));
}
export function answerQuestion(input, selectedPoiId = null) {
  const query = String(input).trim().slice(0, 500);
  if (!query) return response('可以问我楼名、路线或办事资料。我会区分模型里已看到的信息和仍待核验的事项。', ['model-source']);
  const normalized = normalize(query);
  const mentions = placeMentions(query);
  const specificPlaces = [...new Set(mentions.filter(mention => mention.specific).map(mention => mention.place))];
  const matched = searchPlaces(query);
  const contextual = !specificPlaces.length && hasContextualReference(query) && selectedPoiId ? places.find(place => place.id === selectedPoiId) : null;
  const matches = specificPlaces.length ? specificPlaces : contextual ? [contextual, ...matched.filter(place => place.id !== contextual.id)] : matched;
  const endpoints = routeEndpoints(query);
  const routeIntent = endpoints.length === 2 || /怎么走|怎么去|如何走|如何去|路线|导航|从.+?(?:前往|到|去|至)/.test(query);
  const accessDoc = knowledge.find(doc => doc.id === 'access');
  if (asksForModelProvenance(query)) {
    const doc = knowledge.find(item => item.id === 'model-source');
    return response(doc.text, ['model-source']);
  }
  if (accessDoc.keywords.some(keyword => query.includes(keyword))) return response(accessDoc.text, ['access'], focusActions(matches, 2));
  if (routeIntent) {
    if (mentions.filter(mention => mention.specific).length > 2 || /(?:再|然后|接着|之后|返回|回).*(?:前往|到|去|至|回)/.test(normalized)) {
      return response('这段请求包含多个航点，当前一次只预览一段路线，不会静默截断多段行程。请先选一段，例如“从正门到食堂”，到达后再选择下一段。', ['model-source', 'access'], focusActions(matches));
    }
    const [from, to] = endpoints;
    if (!from || !to || matches.length > 2 && !specificPlaces.length) {
      return response('找到了多个可能的地点，或还缺少一段明确的起终点。请选择具体楼栋，例如“从正门到一公寓”；同名或同类地点不会替你随意选择。', ['model-source'], focusActions(matches));
    }
    if (from.id === to.id) return response('起点和终点相同，请选择另一个地点；当前不会生成零段路线。', ['model-source'], focusActions([from]));
    if (from.signageOnly || to.signageOnly) return response(`${from.signageOnly ? from.name : to.name}目前仅确认模型标牌，缺少可靠建筑与入口对应，暂不提供路线示意。`, ['model-source'], focusActions([from, to]));
    return response(`可以打开路线面板，查看“${from.name} → ${to.name}”是否有可用的模型空间示意。\n\n道路连通和入口尚未实地核验，这不是实际导航，不提供米数、步行时间或通行承诺。`, ['model-source', 'access'], [{ type: 'preview_route', from: from.id, to: to.id, label: '打开路线示意' }]);
  }
  const intents = [
    ['arrival', /报到|报道|入学|新生|材料|手续|缴费|学费|学院/],
    ['visitor', /家长|访客|参观|预约|车辆|停车|门禁|进校|入校规则/],
    ['facilities', /厕所|卫生间|饮水|开水|医务|校医|超市|快递|ATM|银行|打印|办事/],
    ['hours', /几点|营业|开门|关闭|开放|周末|什么时候/],
    ['privacy', /隐私|实时位置|定位|自动追踪|登录|收集(?:个人|身份|位置)|保存在本机|本机记录/]
  ];
  for (const [id, pattern] of intents) {
    if (!pattern.test(query)) continue;
    const doc = knowledge.find(item => item.id === id);
    return response((contextual ? `${contextual.name}：` : '') + doc.text, [id], focusActions(matches, 2));
  }
  if (matches.length) {
    if (specificPlaces.length === 1 || matches.length === 1 || contextual) {
      const place = matches[0];
      return response(`${place.name}\n${place.description}\n\n点击下方卡片可在地图中查看。`, ['model-source'], [{ type: 'focus_poi', poiId: place.id, label: `在地图中查看${place.name}` }]);
    }
    return response(`找到 ${matches.length} 个相关地点：${matches.slice(0, 5).map(place => place.name).join('、')}。请选择具体地点查看位置；分类源于模型命名，实际用途待核实。`, ['model-source'], focusActions(matches, 5));
  }
  if (/你好|您好|帮助|能做什么/.test(query)) return response('你好，我是校园小向导。可以帮你找模型中的楼、宿舍和食堂，预览空间路线，也会说明当前缺少哪些官方资料。\n试试问：“笃学楼在哪里？”', ['model-source']);
  return response('现有资料里没有找到可靠答案，不能替学校猜测。你可以换一个楼名、用途或具体问题；报到与通行信息请以校方当期公告为准。', ['model-source', 'arrival']);
}
