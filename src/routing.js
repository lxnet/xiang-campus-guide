export function findRoute(graph, startId, endId, { preference = 'walk', allowUnverified = false } = {}) {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  if (!nodes.has(startId) || !nodes.has(endId)) return { ok: false, reason: 'invalid-node' };
  if (!['walk','luggage','accessible'].includes(preference)) return { ok: false, reason: 'invalid-preference' };
  if (startId === endId) return { ok: false, reason: 'same-place' };
  const adjacency = new Map(graph.nodes.map(node => [node.id, []]));
  for (const edge of graph.edges) {
    if (!nodes.has(edge.from) || !nodes.has(edge.to) || !Number.isFinite(edge.cost) || edge.cost < 0) continue;
    if (edge.closed || (!allowUnverified && !edge.verified)) continue;
    if (preference === 'accessible' && (edge.stepFree !== true || !edge.verified)) continue;
    const cost = edge.cost + (preference === 'luggage' && edge.stairs === true ? edge.cost * 5 : 0);
    adjacency.get(edge.from).push({ target: edge.to, edge, cost });
    if (!edge.oneWay) adjacency.get(edge.to).push({ target: edge.from, edge, cost });
  }
  const distances = new Map([[startId, 0]]);
  const previous = new Map();
  const pending = new Set([startId]);
  while (pending.size) {
    let current = null;
    for (const id of pending) if (current === null || distances.get(id) < distances.get(current)) current = id;
    pending.delete(current);
    if (current === endId) break;
    for (const next of adjacency.get(current)) {
      const cost = distances.get(current) + next.cost;
      if (cost < (distances.get(next.target) ?? Infinity)) {
        distances.set(next.target, cost);
        previous.set(next.target, { id: current, edge: next.edge });
        pending.add(next.target);
      }
    }
  }
  if (!distances.has(endId)) return { ok: false, reason: preference === 'accessible' ? 'accessibility-unverified' : 'no-route' };
  const path = [endId], edges = [];
  while (path[0] !== startId) {
    const previousNode = previous.get(path[0]);
    edges.unshift(previousNode.edge);
    path.unshift(previousNode.id);
  }
  return { ok: true, nodes: path.map(id => nodes.get(id)), edges, cost: distances.get(endId), verified: edges.every(edge => edge.verified), demonstration: graph.demonstration === true };
}

const coordinates = [
  ['gate',-94,207], ['plaza',-94,180], ['axis',-94,150], ['shangxing-front',-94,120],
  ['south-west',-230,180], ['south-mid',-30,180], ['south-east',100,180], ['sidegate',138,207],
  ['west-south',-230,150], ['west-mid',-230,55], ['west-cross',-230,-40], ['west-north',-230,-100],
  ['west-inner',-157,55], ['west-inner-north',-157,-40], ['academic-west',-157,-100], ['academic-center',-70,-100],
  ['center-south',-30,150], ['center-mid',-30,55], ['center-cross',-30,-40], ['center-north',-30,-100],
  ['east-south',100,150], ['east-mid',100,55], ['east-cross',100,-40], ['east-north',100,-100],
  ['academic-east',170,-100], ['eastgate',258,-54]
];
const pairs = [
  ['gate','plaza'], ['plaza','axis'], ['axis','shangxing-front'], ['plaza','south-mid'], ['plaza','south-west'],
  ['south-mid','south-east'], ['south-east','sidegate'], ['south-east','east-south'], ['south-mid','center-south'],
  ['south-west','west-south'], ['west-south','west-mid'], ['west-mid','west-cross'], ['west-cross','west-north'],
  ['west-mid','west-inner'], ['west-inner','west-inner-north'], ['west-inner-north','academic-west'],
  ['west-north','academic-west'], ['academic-west','academic-center'], ['academic-center','center-north'],
  ['center-north','east-north'], ['east-north','academic-east'], ['academic-east','eastgate'],
  ['center-south','center-mid'], ['center-mid','center-cross'], ['center-cross','center-north'],
  ['east-south','east-mid'], ['east-mid','east-cross'], ['east-cross','east-north'],
  ['center-cross','east-cross'], ['west-inner-north','center-cross'], ['axis','center-south']
];
export const demoGraph = {
  demonstration: true, unitsPerMeter: null,
  nodes: coordinates.map(([id,x,z]) => ({ id, position:[x, .65, z] })),
  edges: pairs.map(([from,to], index) => {
    const a = coordinates.find(n => n[0] === from), b = coordinates.find(n => n[0] === to);
    return { id:`demo-${index}`, from, to, cost:Math.hypot(a[1]-b[1],a[2]-b[2]), verified:false, stepFree:'unknown', stairs:'unknown' };
  })
};
export function demoNodeFor(place) {
  if (place.id === 'gate' || place.id === 'sidegate' || place.id === 'eastgate') return place.id;
  if (place.id === 'shangxing') return 'shangxing-front';
  return demoGraph.nodes.reduce((nearest,node) => {
    const distance = n => Math.hypot(n.position[0]-place.position[0], n.position[2]-place.position[2]);
    return distance(node) < distance(nearest) ? node : nearest;
  }).id;
}
export function previewRoute(from, to, preference = 'walk') {
  if (!from || !to) return { ok:false, reason:'missing-place' };
  if (from.id === to.id) return { ok:false, reason:'same-place' };
  if (from.signageOnly || to.signageOnly) return { ok:false, reason:'signage-only' };
  if (preference === 'accessible') return { ok:false, reason:'accessibility-unverified' };
  const start = demoNodeFor(from), end = demoNodeFor(to);
  if (start === end) return { ok:false, reason:'shared-demo-node' };
  return findRoute(demoGraph, start, end, { preference, allowUnverified:true });
}
