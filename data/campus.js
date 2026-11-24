export const DATA_VERSION = 'campus-original-v1';
export const categories = [
  { id: 'all', label: '全部', icon: 'grid' },
  { id: 'academic', label: '教学', icon: 'building' },
  { id: 'dorm', label: '宿舍', icon: 'home' },
  { id: 'dining', label: '餐饮', icon: 'food' },
  { id: 'sports', label: '运动', icon: 'ball' },
  { id: 'gate', label: '出入', icon: 'gate' }
];
export const places = [
  { id: 'gate', name: '校园正门', category: 'gate', zone: '入校第一站', icon: 'gate', aliases: ['正门', '校门', '大门', 'zhengmen'], meshNames: ['正门_入口铺装', '正门_校名墙'], anchor: '正门_校名墙', priority: 1, image: 'gate.png', description: '从这里，开始认识校园。模型中可见正门广场、校名墙和步行主轴。入校要求与开放情况请以校方当期通知为准。', sourceNote: '模型正门构件；配图为附件目录中的正门参考照片。' },
  { id: 'duxue', name: '笃学楼', category: 'academic', zone: '教学建筑', icon: 'building', aliases: ['主教学楼', '笃学', 'duxue', '教学楼'], meshNames: ['笃学楼'], anchor: '笃学楼', priority: 2, description: '先记住它的名字与外形，再慢慢熟悉每一间教室。该地点由模型中的“笃学楼”主体定位，具体院系、教室和办事功能尚待核实。' },
  { id: 'shangxing', name: '尚行楼', category: 'academic', zone: '校园建筑', icon: 'building', aliases: ['尚行', 'shangxing'], meshPrefix: '尚行楼_', anchor: '尚行楼_中庭屋面', priority: 3, description: '模型保留了建筑体量、中庭与入口构件，可用来认识建筑外观。实际用途与可进入的入口暂未核验。' },
  { id: 'dining', name: '软件餐厅', category: 'dining', zone: '日常生活', icon: 'food', aliases: ['食堂', '餐厅', '吃饭', '饭堂', '软件食堂', 'shitang'], meshNames: ['软件餐厅'], anchor: '软件餐厅', priority: 4, description: '找个地方好好吃饭，是熟悉新生活的第一步。模型中餐饮建筑命名为“软件餐厅”；营业时间、支付方式和窗口信息仍待校方提供。' },
  { id: 'track', name: '田径操场', category: 'sports', zone: '运动与休闲', icon: 'ball', aliases: ['操场', '田径场', '跑道', '跑步', '运动', 'caochang'], meshPrefix: '操场_', anchor: '操场_内场草皮', priority: 5, description: '校园里很好辨认的开阔地标。模型中可以看到环形跑道和内场草皮，适合在认识校园时作为方向参照；实际开放安排待确认。' },
  { id: 'dorm1', name: '一公寓', category: 'dorm', zone: '生活区', icon: 'home', aliases: ['一号宿舍', '1公寓', '1号楼', '宿舍', '宿舍楼', '公寓', '寝室'], meshNames: ['一公寓'], anchor: '一公寓', priority: 6, description: '模型中的学生公寓之一。请按自己的住宿通知确认楼栋，入住手续、入口与访客规则以学校规定为准。' },
  { id: 'zhixing', name: '知行楼', category: 'academic', zone: '教学建筑', icon: 'building', aliases: ['知行', 'zhixing'], meshNames: ['知行楼'], anchor: '知行楼', priority: 8, description: '模型命名为“知行楼”的建筑。可查看其在校园中的相对位置，楼内功能和入口信息待校方核实。' },
  { id: 'hengzhi', name: '恒志楼', category: 'academic', zone: '教学建筑', icon: 'building', aliases: ['恒志', 'hengzhi'], meshNames: ['恒志楼'], anchor: '恒志楼', priority: 9, description: '校园模型中一处较高的建筑地标。名称来自模型，不代表已经核实的院系或行政办公安排。' },
  { id: 'shuangxin', name: '双馨楼', category: 'academic', zone: '教学建筑', icon: 'building', aliases: ['双馨', 'shuangxin'], meshNames: ['双馨楼'], anchor: '双馨楼', priority: 10, description: '通过建筑轮廓与周边道路建立位置印象。地点名称可在模型中确认，具体用途、开放安排尚未核验。' },
  { id: 'xingyuan', name: '行远楼', category: 'academic', zone: '教学建筑', icon: 'building', aliases: ['行远', 'xingyuan'], meshNames: ['行远楼'], anchor: '行远楼', priority: 11, description: '模型中可辨认的校园建筑。使用地图查找相对位置，进入建筑前请留意现场标识与学校规定。' },
  { id: 'gym', name: '体育馆', category: 'sports', zone: '体育设施', icon: 'ball', aliases: ['球馆', '体育', '篮球', 'tiyuguan'], meshNames: ['体育馆'], anchor: '体育馆', priority: 12, description: '模型中命名为“体育馆”的室内体育建筑。开放时段、预约方式与可进行的运动项目暂未核实。' },
  { id: 'gymnastics', name: '体操馆', category: 'sports', zone: '体育设施', icon: 'ball', aliases: ['体操', 'ticaoguan'], meshNames: ['体操馆'], anchor: '体操馆', priority: 18, description: '模型中的体育设施之一；预约、使用对象和开放时间以校方信息为准。' },
  ...['二','三','四','五','六','七','八','九'].map((n,i) => ({ id: `dorm${i+2}`, name: `${n}公寓`, category: 'dorm', zone: '生活区', icon: 'home', aliases: [`${n}号宿舍`, `${i+2}公寓`, `${i+2}号宿舍`, '宿舍', '公寓', '寝室'], meshNames: [`${n}公寓`], anchor: `${n}公寓`, priority: 20+i, description: '模型中的学生公寓。住宿安排因个人通知而异，不自动分配或推断宿舍；入口、管理规则与入住办理信息待核验。' })),
  { id: 'eastgate', name: '学校东门', category: 'gate', zone: '出入校口', icon: 'gate', aliases: ['东门', 'dongmen'], meshPrefix: '出入口_学校东门_', anchor: '出入口_学校东门_门楣', priority: 16, description: '名称来自模型构件“学校东门”。当前是否开放、允许何类人员通行，尚无已审核资料。' },
  { id: 'sidegate', name: '学校侧门', category: 'gate', zone: '出入校口', icon: 'gate', aliases: ['侧门', 'cemen'], meshPrefix: '出入口_学校侧门_', anchor: '出入口_学校侧门_门楣', priority: 17, description: '模型中标注的一处校园出入口。查看位置不代表获得通行许可，请以现场管理和校方公告为准。' },
  { id: 'library-sign', name: '图书馆标牌', category: 'academic', zone: '仅确认模型标牌', icon: 'book', aliases: ['图书馆', '图书', '借书', '自习', 'tushuguan'], meshNames: ['楼名_图书馆'], anchor: '楼名_图书馆', priority: 30, signageOnly: true, description: '在模型中找到“图书馆”文字标牌，但没有独立的图书馆主体映射。不能据此认定它等同尚行楼；实际建筑、入口与开放时间请向校方确认。' }
];
export const journeys = {
  student: { title: '新生入校清单', description: '从校门开始，一起认识你的新校园。', steps: [
    { id: 'notice', title: '确认当期报到通知', text: '查看学院、日期与材料要求，先把重要信息放在手边。', question: '新生报到需要什么材料？' },
    { id: 'gate', title: '认识入校第一站', text: '看看校园正门，确认实际开放的入校口。', poiId: 'gate' },
    { id: 'checkin', title: '找到你的报到点', text: '本项目尚未录入官方报到点，请先查看迎新公告。', question: '我应该去哪里报到？' },
    { id: 'dorm', title: '安顿好行李', text: '按住宿通知选择自己的公寓，不必急着认识所有路。', category: 'dorm' },
    { id: 'dining', title: '好好吃第一顿饭', text: '先找到餐厅位置，营业信息请留意现场公告。', poiId: 'dining' },
    { id: 'class', title: '提前认识教学楼', text: '对照课表熟悉楼名，明天从容出门。', category: 'academic' }
  ] },
  parent: { title: '家长陪同清单', description: '陪他们开启新生活，也让你少一份操心。', steps: [
    { id: 'rules', title: '确认家长入校安排', text: '陪同、车辆和住宿区通行规则需查看校方当期公告。', question: '家长和访客可以进入校园吗？' },
    { id: 'gate', title: '认识校园出入口', text: '先找到约定的入口，避免在陌生校园反复绕行。', category: 'gate' },
    { id: 'dorm', title: '送行李到指定区域', text: '以学校安排为准，模型不代表宿舍内部开放。', category: 'dorm' },
    { id: 'meal', title: '找一处餐饮地点', text: '查找模型中的餐厅，支付与开放信息待确认。', poiId: 'dining' },
    { id: 'leave', title: '约定返程集合点', text: '手动选择开放出口，不追踪家人位置。', poiId: 'gate' }
  ] },
  visitor: { title: '访客校园初识', description: '循着地标慢慢走，认识一所学校的日常。', steps: [
    { id: 'rules', title: '先了解访客规则', text: '参观前确认是否需要预约，导览不代替门禁许可。', question: '访客参观有什么要求？' },
    { id: 'gate', title: '从校园正门出发', text: '看看校名墙与入校广场，建立第一眼的方向感。', poiId: 'gate' },
    { id: 'learn', title: '认识学习空间', text: '查看笃学楼等地标，实际开放区域待校方确认。', poiId: 'duxue' },
    { id: 'sports', title: '走近校园日常', text: '在地图上认识操场与体育设施。', poiId: 'track' },
    { id: 'leave', title: '找到返程出入口', text: '选择合法开放的出口，留意现场通行指示。', category: 'gate' }
  ] }
};
export const suggestedQuestions = ['笃学楼在哪里？', '从正门怎么去食堂？', '新生报到需要什么材料？', '有没有无障碍路线？'];
export const knowledge = [
  { id: 'model-source', title: '校园模型 · 地点名称', source: '原始 campus.glb / model-index.json', status: '模型名称已提取，业务属性待核验', keywords: ['模型', '数据', '来源', '学校', '校园'], text: '当前地点名称与空间位置来自用户提供的校园建模文件。学校正式名称、建筑用途、入口、开放时间等尚未获得校方确认。' },
  { id: 'arrival', title: '迎新资料尚未接入', source: '本项目资料状态说明', status: '待补充官方迎新通知', keywords: ['报到', '报道', '入学', '新生', '材料', '手续', '缴费', '学费', '学院'], text: '当前没有已审核的当期迎新通知，无法确认报到地点、材料清单、办理时间或费用。请以你所在学院的最新官方通知为准。无需在这里提供姓名、学号或身份证。' },
  { id: 'access', title: '无障碍信息核验状态', source: '本项目路网与入口状态说明', status: '尚未进行实地核验', keywords: ['无障碍', '轮椅', '台阶', '坡道', '电梯', '行李'], text: '模型不包含经核验的坡度、台阶、净宽和电梯可用性，暂时不能承诺无障碍通行或行李友好路线。页面可预览空间示意，实际通行请先向学校确认。' },
  { id: 'visitor', title: '访客与陪同规则待确认', source: '本项目资料状态说明', status: '待补充学校当期公告', keywords: ['家长', '访客', '参观', '预约', '车辆', '停车', '门禁', '进校', '入校规则'], text: '访客预约、陪同人员、车辆进校与宿舍访问规则尚未接入。地图显示入口，不代表该入口开放或允许访问。请以学校官方通知和现场管理为准。' },
  { id: 'facilities', title: '便民设施待采集', source: '本项目 POI 采集清单', status: '待实地采集', keywords: ['厕所', '卫生间', '饮水', '开水', '医务', '校医', '超市', '快递', 'ATM', '银行', '打印', '办事'], text: '当前模型中尚无可核实的该类便民或办事点数据，不能编造位置。后续需由学校或志愿者核对后录入地点、入口和开放信息。' },
  { id: 'hours', title: '开放时间待核验', source: '本项目业务资料状态说明', status: '没有实时开放数据', keywords: ['几点', '时间', '营业', '开门', '关闭', '开放', '预约', '周末'], text: '目前没有经审核的开放时间或实时营业状态，不能判断现在是否开放。请查看该地点的校方公告或现场提示。' },
  { id: 'privacy', title: '使用与隐私说明', source: '向校园 · 项目使用说明', status: '当前版本功能说明', keywords: ['定位', '隐私', '位置', '登录'], text: '本页面不读取实时位置，路线起点由你手动选择，当前选择只在本次页面使用中保留。任务记录只保存在本机，清空即可移除；在线 AI 仅在服务器配置后启用，密钥不进入浏览器。' }
];
export function bindPlaces(index) {
  return places.map(place => {
    const objects = index.objects.filter(object => place.meshPrefix ? object.name.startsWith(place.meshPrefix) : place.meshNames.includes(object.name));
    const anchor = index.objects.find(object => object.name === place.anchor);
    if (!anchor || !objects.length) throw new Error(`地点未关联到模型：${place.id}`);
    const min = [0,1,2].map(axis => Math.min(...objects.map(o => o.min[axis])));
    const max = [0,1,2].map(axis => Math.max(...objects.map(o => o.max[axis])));
    return { ...place, position: anchor.center, bounds: { min, max }, modelRefs: objects.map(o => o.name), verified: false, entranceId: null, openingHours: null };
  });
}
