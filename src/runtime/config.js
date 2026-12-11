// 所有 IP 相关文案与玩法数据集中在这里。审核或版权原因需要替换时只改这一个文件。
// 注意：大厦内外与工牌上的「A」字标用的是官方矢量形状（见 shared/logo.js，来源 Wikimedia Commons，PD-textlogo）。
// 商标权归其权利人所有，本项目仅作非商用粉丝创作；若要下架或替换，只改 shared/logo.js 这一个文件即可。
export const IP = {
  tower: '复仇者大厦',
  towerEn: 'AVENGERS TOWER',
  butler: 'J.A.R.V.I.S.',
  badge: '员工工牌',
  releaseDate: '2026-12-18',
  releaseName: '新片上映'
};

export const DEPARTMENTS = ['战甲维护部', '战略简报部', '后勤保障部', '外星事务部', '大厦运营部'];

// 六维属性：每个交互选项都会改变它，最终决定工牌上的英雄结局
export const STATS = [
  { id: 'tech', name: '技术', en: 'TECH' },
  { id: 'tactics', name: '战术', en: 'TACTICS' },
  { id: 'social', name: '社交', en: 'SOCIAL' },
  { id: 'grit', name: '胆识', en: 'GRIT' },
  { id: 'insight', name: '洞察', en: 'INSIGHT' },
  { id: 'vigor', name: '体能', en: 'VIGOR' }
];

// 主任务（显示在待办面板）。日常交互点不在这张表里，在导航面板的「今日可做」里。
export const TODO = [
  { id: 'clockin', label: '到前台刷工牌打卡', area: 'lobby', areaName: '大堂', target: 'clockin' },
  { id: 'brief', label: '去全息简报台听今日简报', area: 'lobby', areaName: '大堂', target: 'brief' },
  { id: 'armor', label: '去战甲工坊给战甲做诊断', area: 'workshop', areaName: '工坊', target: 'armor' },
  { id: 'hammer', label: '举锤挑战', area: 'lounge', areaName: '休息区', target: 'hammer' }
];

// 交互点：area + target 对应场景里的 hotspot id。
// 每个选项的 fx 是属性增量（可为负），log 会记到工牌上，repeat 表示可以重复做。
export const SPOTS = {
  clockin: {
    area: 'lobby', target: 'clockin', main: true, title: '前台打卡', repeat: false,
    q: '早上好。打卡有三种方式，你选哪种？',
    options: [
      { id: 'early', label: '提前十分钟到，在门口等前台开门', fx: { tactics: 2, grit: 1 }, log: '提前到岗', reply: '提前到岗。前台说你比她来得还早。' },
      { id: 'ontime', label: '准点刷工牌，一秒不差', fx: { tactics: 1, tech: 1 }, log: '准点打卡', reply: '准点。工牌读卡器对你的节奏很满意。' },
      { id: 'rush', label: '踩着点冲进来，工牌差点没刷上', fx: { grit: 2, social: 1 }, log: '极限打卡', reply: '最后一秒。全大厦都看到了你的冲刺。' }
    ]
  },
  brief: {
    area: 'lobby', target: 'brief', main: true, title: '全息简报', repeat: false,
    q: '今天大厦警报等级是橙色，多元宇宙读数不太稳定。你打算怎么过今天？',
    options: [
      { id: 'diligent', label: '先把手头的活干完', fx: { tactics: 2, tech: 1 }, log: '先干活', reply: '很好。稳妥的选择，斯塔克先生也会同意。' },
      { id: 'social', label: '去认识一下其他同事', fx: { social: 2, insight: 1 }, log: '先去社交', reply: '社交也是生产力。休息区有同事在等你。' },
      { id: 'slacker', label: '摸鱼是我的超能力', fx: { vigor: 2, tactics: -1 }, log: '摸鱼宣言', reply: '……已记录在案。祝你今天过得愉快。' }
    ]
  },
  reception: {
    area: 'lobby', target: 'reception', main: false, title: '访客登记台', repeat: true,
    q: '一位自称是记者的访客要见斯塔克先生，没有预约。',
    options: [
      { id: 'process', label: '按流程登记，请他留下联系方式', fx: { tactics: 2, social: 1 }, log: '按流程接待', reply: '流程走完，访客留下了名片。' },
      { id: 'probe', label: '聊两句，套出他的真实来意', fx: { social: 2, insight: 2 }, log: '套话成功', reply: '他其实是想拍一张大厦外景。虚惊一场。' },
      { id: 'cover', label: '告诉他斯塔克先生今天不在（其实在）', fx: { grit: 2, tactics: 1 }, log: '替老板挡人', reply: '访客走了。斯塔克先生对此表示满意。' }
    ]
  },
  pantry: {
    area: 'lobby', target: 'pantry', main: false, title: '茶水间', repeat: true,
    q: '茶水间。咖啡机、冰箱、微波炉都在。',
    options: [
      { id: 'coffee', label: '手冲一杯黑咖啡，顺便看技术文档', fx: { tech: 2, insight: 1 }, log: '手冲咖啡', reply: '咖啡很苦，文档很有用。' },
      { id: 'bar', label: '吃两份能量棒，补充体力', fx: { vigor: 2, grit: 1 }, log: '能量棒', reply: '体力回满了。口感不予评价。' },
      { id: 'treat', label: '给同事们带一圈饮料', fx: { social: 2, vigor: 1 }, log: '请同事喝饮料', reply: '茶水间瞬间变成了社交现场。' }
    ]
  },
  armor: {
    area: 'workshop', target: 'armor', main: true, title: '战甲诊断台', repeat: false,
    q: '诊断台已就绪。台上这套战甲的能源读数有点飘，你要怎么处理？',
    options: [
      { id: 'calibrate', label: '校准能源核心', fx: { tech: 3 }, log: '校准能源核心', reply: '核心输出稳定了。战甲自检通过，辛苦了。' },
      { id: 'repair', label: '更换受损部件', fx: { tech: 2, vigor: 1 }, log: '更换受损部件', reply: '左臂伺服已换新。战甲自检通过，辛苦了。' },
      { id: 'peek', label: '只是进来看看', fx: { insight: 1, grit: 1 }, log: '围观战甲', reply: '……战甲自检未完成。算了，你开心就好。' }
    ]
  },
  bench: {
    area: 'workshop', target: 'bench', main: false, title: '工作台', repeat: true,
    q: '工作台上摊着一堆零件和一份没写完的图纸。',
    options: [
      { id: 'sort', label: '帮忙把零件分门别类', fx: { tactics: 2, tech: 1 }, log: '整理零件', reply: '零件各归其位。工程师们松了一口气。' },
      { id: 'finish', label: '试着把图纸补完', fx: { tech: 3, insight: 1 }, log: '补完图纸', reply: '图纸补完了。居然还画得挺对。' },
      { id: 'gadget', label: '顺手做个奇怪的小装置', fx: { insight: 2, grit: 1 }, log: '做了个小装置', reply: '没人知道它干什么用，包括你自己。' }
    ]
  },
  sim: {
    area: 'workshop', target: 'sim', main: false, title: '训练模拟器', repeat: true,
    q: '全息训练舱已启动。今天练什么？',
    options: [
      { id: 'melee', label: '近身格斗', fx: { vigor: 3, grit: 1 }, log: '格斗训练', reply: '陪练机器人报废了两个。' },
      { id: 'tactics', label: '战术推演', fx: { tactics: 3, insight: 1 }, log: '战术推演', reply: '推演结果：你能活到第三回合。' },
      { id: 'shoot', label: '射击与反应', fx: { insight: 2, grit: 2 }, log: '射击训练', reply: '命中率比昨天高了 3%。' }
    ]
  },
  datacrux: {
    area: 'workshop', target: 'datacrux', main: false, title: '数据中心', repeat: true,
    q: '数据中心的终端亮着。里面是所有任务档案，和一些不该看的东西。',
    options: [
      { id: 'files', label: '调阅任务档案，研究敌人', fx: { insight: 3, tactics: 1 }, log: '研究敌人档案', reply: '你对敌人的了解又深了一层。' },
      { id: 'curate', label: '整理战术数据库', fx: { tactics: 3 }, log: '整理战术库', reply: '数据库干净了。指挥官很欣慰。' },
      { id: 'gossip', label: '翻翻同事的差评记录', fx: { social: 2, insight: 1 }, log: '看了同事的差评', reply: '……你看到了不该看的东西。' }
    ]
  },
  hammer: {
    area: 'lounge', target: 'hammer', main: true, title: '举锤挑战', repeat: true,
    q: '石台上放着一把锤子。看起来很沉。你打算怎么试？',
    options: [
      { id: 'twohands', label: '双手握住，直接举', fx: { vigor: 2 }, log: '双手举锤', reply: '你握住了锤柄。', bonus: 0.06 },
      { id: 'leverage', label: '先找找支点和重心', fx: { tech: 2 }, log: '找支点举锤', reply: '你算了一下力臂。', bonus: 0.04 },
      { id: 'breath', label: '深吸一口气，默念我能行', fx: { grit: 2 }, log: '深呼吸举锤', reply: '你调整了呼吸。', bonus: 0.05 }
    ]
  },
  bar: {
    area: 'lounge', target: 'bar', main: false, title: '无酒精特调吧台', repeat: true,
    q: '这里的特调都不含酒精。冰桶刚补满，今天想喝点什么？',
    options: [
      { id: 'special', label: '尝尝青柠特调', fx: { social: 2, grit: 1 }, log: '喝了青柠特调', reply: '青柠碰上碎冰，第一口就醒神了。' },
      { id: 'soda', label: '来杯冰镇气泡水', fx: { vigor: 2 }, log: '气泡水', reply: '气泡噼啪作响。索尔凑过来问，是谁在杯子里打雷？' },
      { id: 'mix', label: '给同事和自己各调一杯果饮', fx: { social: 3 }, log: '调了两杯果饮', reply: '你刚插好薄荷叶，同事已经端走了一杯。' }
    ]
  },
  kitchen: {
    area: 'lounge', target: 'kitchen', main: false, title: '厨房', repeat: true,
    q: '厨房。冰箱上贴满了便利贴。',
    options: [
      { id: 'cook', label: '认真做一顿饭', fx: { vigor: 2, tech: 1 }, log: '做了一顿饭', reply: '番茄意面。火候刚好。' },
      { id: 'pizza', label: '热两块披萨，喊同事一起吃', fx: { social: 2, vigor: 1 }, log: '分享披萨', reply: '披萨被秒光。没有人问你付钱没有。' },
      { id: 'snack', label: '翻找冰箱最里面的零食', fx: { insight: 2, grit: 1 }, log: '找到隐藏零食', reply: '在冷冻层后面找到了去年的巧克力。' }
    ]
  },
  sofa: {
    area: 'lounge', target: 'sofa', main: false, title: '沙发区', repeat: true,
    q: '沙发区。茶几上有一副没打完的牌。',
    options: [
      { id: 'comic', label: '看漫画', fx: { insight: 2 }, log: '看了漫画', reply: '漫画里的复仇者大厦画得不太对。' },
      { id: 'nap', label: '午睡二十分钟', fx: { vigor: 2, grit: 1 }, log: '午睡', reply: '你睡着了。没有人打扰你。' },
      { id: 'cards', label: '跟同事打牌', fx: { social: 2, tactics: 1 }, log: '打牌', reply: '你输了一局，然后赢了三局。' }
    ]
  }
};

// 英雄结局：按属性占比加权打分，最高者成为工牌上的「今日归属」
export const HEROES = [
  { id: 'iron', name: '钢铁侠', title: '技术专家', motto: '先把它做出来，再谈它像不像。', color: '#ffb454', glyph: 'hex', w: { tech: 3.0, insight: 1.0, grit: 0.5 } },
  { id: 'cap', name: '美国队长', title: '战术核心', motto: '计划可以改，原则不能改。', color: '#7fb6ff', glyph: 'shield', w: { tactics: 3.0, grit: 1.0, social: 0.6 } },
  { id: 'thor', name: '雷神', title: '雷霆同事', motto: '今天也请把咖啡留给我。', color: '#9fe8ff', glyph: 'bolt', w: { grit: 3.0, vigor: 1.4 } },
  { id: 'hulk', name: '绿巨人', title: '体能担当', motto: '别惹我，也别动我的冰箱。', color: '#7ee08a', glyph: 'fist', w: { vigor: 3.0, grit: 1.0 } },
  { id: 'widow', name: '黑寡妇', title: '情报专家', motto: '我什么都没问，你什么都说了。', color: '#ff6f7d', glyph: 'hourglass', w: { social: 2.2, insight: 2.2 } },
  { id: 'hawkeye', name: '鹰眼', title: '观察者', motto: '我看见了，你没看见。', color: '#c9a2ff', glyph: 'target', w: { insight: 3.0, tactics: 1.0 } },
  { id: 'spidey', name: '蜘蛛侠', title: '好奇新人', motto: '这栋楼里到底藏了多少彩蛋？', color: '#ff8f5a', glyph: 'web', w: { insight: 1.5, social: 1.5, vigor: 1.0, grit: 0.8 } },
  { id: 'strange', name: '奇异博士', title: '学者', motto: '答案在第 1400 种可能里。', color: '#ffd66b', glyph: 'eye', w: { insight: 2.0, tech: 2.0 } },
  { id: 'panther', name: '黑豹', title: '守护者', motto: '守护不是姿态，是日常。', color: '#b8a2ff', glyph: 'claw', w: { tactics: 2.0, tech: 1.4, vigor: 1.2 } },
  { id: 'wanda', name: '旺达', title: '共情者', motto: '我听得出你没说出口的那部分。', color: '#ff7ad9', glyph: 'orb', w: { social: 2.6, grit: 1.4 } }
];

// 彩蛋：area = 所在区域，hint = 导航面板里给未发现者的提示
export const EGGS = {
  hammer:    { name: '举锤挑战', area: 'lounge', hint: '休息区那把锤子' },
  logo:      { name: '标志保养', area: 'lobby', hint: '大堂北墙的发光标志' },
  colleague: { name: '社交达人', area: 'lobby', hint: '和两位全息同事都聊聊' },
  window:    { name: '观景达人', area: 'lobby', hint: '在落地窗前朝外站一会儿' },
  arms:      { name: '机械臂', area: 'workshop', hint: '工坊里的机械臂' },
  bike:      { name: '摩托', area: 'workshop', hint: '工坊角落那辆摩托' },
  reactor:   { name: '方舟反应堆', area: 'workshop', hint: '工坊尽头那台发光的反应堆' },
  shield:    { name: '圆盾', area: 'lounge', hint: '茶几上靠着的圆盾' },
  fridge:    { name: '冰箱贴', area: 'lounge', hint: '厨房冰箱上的便利贴' },
  pager:     { name: '传呼机', area: 'lounge', hint: '吧台角落那台老式传呼机' },
  tesseract: { name: '宇宙魔方', area: 'lounge', hint: '沙发区书架上的蓝色方块' },
  // 成员们留下的东西：都是普通物件，靠这里的名字和 EGG_LINES 里管家的一句话点出是谁的
  bag:        { name: '漏沙的沙袋', area: 'lounge', hint: '休息区南侧的训练角' },
  gramophone: { name: '老式留声机', area: 'lounge', hint: '休息区西墙的矮柜上' },
  darts:      { name: '飞镖盘和弓', area: 'lounge', hint: '休息区东墙，电梯北边' },
  dent:       { name: '地板上的坑', area: 'lounge', hint: '吧台前面围着锥桶的地方' },
  takeout:    { name: '外卖纸袋', area: 'lounge', hint: '厨房台面上' },
  yoga:       { name: '冥想角', area: 'lounge', hint: '南窗边的垫子和茶盘' },
  mug:        { name: '大号饮料杯', area: 'lounge', hint: '吧台上最大的那只杯子' },
  shoes:      { name: '一双旧舞鞋', area: 'lounge', hint: '书架侧面的挂钩' },
  pad:        { name: '窗外的停机坪', area: 'lounge', hint: '隔着南侧落地窗往外看' },
  case:       { name: '银色手提箱', area: 'lobby', hint: '大堂北侧东边的长凳上' },
  notice:     { name: '电梯口的告示', area: 'lobby', hint: '大堂电梯厅两扇门之间' },
  roster:     { name: '今日值班牌', area: 'lobby', hint: '大堂入口西侧的立牌' },
  model:      { name: '全息大厦模型', area: 'lobby', hint: '大堂入口东侧的展示台' },
  ext:        { name: '灭火器', area: 'workshop', hint: '工坊右边那台机械臂脚下' },
  orbs:       { name: '两团全息球', area: 'workshop', hint: '工坊电梯出来左前方的展示台' },
  arrows:     { name: '箭头试制盘', area: 'workshop', hint: '工坊西墙的工作台上' }
};

// 成就：test 在 game.js 里按状态判定
export const ACHIEVEMENTS = [
  { id: 'on_time', name: '准时上班', desc: '完成打卡' },
  { id: 'all_main', name: '全勤', desc: '四项主任务全部完成' },
  { id: 'worthy', name: '配得上', desc: '成功举起雷神之锤' },
  { id: 'first_egg', name: '第一个彩蛋', desc: '发现任意一个彩蛋' },
  { id: 'egg_hunter', name: '彩蛋猎人', desc: '发现 6 个以上彩蛋' },
  { id: 'social', name: '社交达人', desc: '和所有全息同事都聊过' },
  { id: 'tea', name: '茶水间常客', desc: '在茶水间、吧台或厨房累计 3 次' },
  { id: 'slacker', name: '摸鱼之王', desc: '选过 3 次以上摸鱼或休息类选项' },
  { id: 'elevator', name: '电梯常客', desc: '换层 4 次以上' },
  { id: 'viewer', name: '观景达人', desc: '在大堂落地窗前站满 4 秒' },
  { id: 'armor_tech', name: '战甲专家', desc: '校准能源核心' },
  { id: 'logo', name: '标志保养', desc: '点击大堂发光标志 5 次' },
  { id: 'grit', name: '毅力可嘉', desc: '举锤尝试 3 次以上' },
  { id: 'perfection', name: '完美主义', desc: '所有交互点都做过一遍' },
  { id: 'theorist', name: '理论派', desc: '只做主任务，一个日常都不碰' }
];

export const COLLEAGUE_LINES = {
  colleagueA: ['欢迎入职。工牌别弄丢，补办要等三个工作日。', '今天别惹博士生气，伽马读数一高我就得跑。'],
  colleagueB: ['听说你是新来的？简报台在环形前台中间。', '锤子的事……我劝你别试。真的。'],
  tech: ['工坊的规矩：别乱碰机械臂，除非你戴了护目镜。', '展示柜里那七套，每一套都有自己的脾气。'],
  colleagueC: ['顶层视野最好。吧台的青柠特调记在部门账上。', '那把锤子放了很久了，没人敢动。']
};

export const HAMMER_TEXT = {
  intro: '你握住锤柄。',
  hold: '按住用力',
  lift: '你举起了雷神之锤。',
  wobble: '锤子动了一毫米，然后落回原位。',
  fail: '纹丝不动。'
};

export const EGG_LINES = {
  logo: '标志亮度正常。',
  window: '你在落地窗前站了很久。',
  arms: '机械臂完成了今日自检。',
  bike: '油箱是满的。钥匙不在车上。',
  reactor: '反应堆输出稳定。读数有点眼熟。',
  shield: '盾面上有一道旧划痕。没人愿意提。',
  fridge: '便利贴上写着：谁再偷吃我的酸奶，后果自负。',
  pager: '传呼机上只有一行字：呼叫中。',
  tesseract: '方块里封着一团蓝色的光。最好别碰。',
  bag: '沙袋又裂了，这是本月第十一个。队长说老式的更耐打，采购部不这么看。',
  gramophone: '唱片是四十年代的。队长每周三晚上来听，听完自己把唱针擦一遍。',
  darts: '三镖全在靶心，间距不到一厘米。巴顿特工说那天他状态一般。',
  dent: '地板维修排在下周。斯塔克先生批注：先别修，留着当纪念。',
  takeout: '街角那家烤肉卷饼。上次大战打完，全队在那儿坐了一个钟头，谁也没说话。',
  yoga: '班纳博士的冥想角。心率监测显示平稳，路过请放轻脚步。',
  mug: '这只杯子能装三升。索尔说在他老家这算小杯。',
  shoes: '一双旧舞鞋，鞋尖磨得发亮。罗曼诺夫特工没解释过，也没人敢问。',
  pad: '停机坪已清空。通道上那几道环是卸甲用的，斯塔克先生嫌站着脱太慢。',
  case: '登记为「贵重物品，请勿离手」。上一次有人离手，整栋楼找了它一整天。',
  notice: '告示：体重超过限载的同事请走楼梯。全楼只有一位需要看这块牌子，他不太高兴。',
  model: '大厦的全息模型。楼顶那排字母如今只剩一个 A，后来就干脆不补了。',
  ext: '灭火器归这台机械臂保管。它用得很勤，大多数时候并没有着火。',
  orbs: '琥珀色那团是我。蓝色那团还没取名，斯塔克先生和博士都说先别接电。',
  arrows: '爆破、抓钩、电磁，还有一支只写着「回旋，别问」。巴顿特工的订单从不重样。'
};

// 值班牌：点开是一页清单（每行一位），不走播报条
export const ROSTER = {
  title: '今日值班牌',
  text: '斯塔克先生：工坊，已连续四十小时没合眼\n队长：晨跑未归，已经套了你三圈\n罗曼诺夫特工：外勤，归期保密\n巴顿特工：在通风管道里，别问\n班纳博士：实验室，请勿高声\n索尔：不在地球，快递请代收'
};

export const DEMO = { showStats: true };
