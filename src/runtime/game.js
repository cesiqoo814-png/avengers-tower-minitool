// 玩法逻辑（不依赖渲染）：六维属性、交互选择、彩蛋、成就、英雄结局与工牌数据。
import { IP, DEPARTMENTS, STATS, SPOTS, HEROES, EGGS, ACHIEVEMENTS } from './config.js';

// 「摸鱼或休息」类选项：用于摸鱼之王成就
const SLACK = { 'brief:slacker': 1, 'sofa:nap': 1, 'bar:soda': 1, 'armor:peek': 1, 'datacrux:gossip': 1, 'pantry:bar': 1 };
const TEA = { pantry: 1, bar: 1, kitchen: 1 };
const DAILY = Object.keys(SPOTS).filter(function (k) { return !SPOTS[k].main; });

function blankStats() { const s = {}; for (const k of STATS) s[k.id] = 0; return s; }

export function createGame() {
  const state = {
    phase: 'title', name: '新同事',
    tasks: { clockin: false, brief: false, armor: false, hammer: false },
    stats: blankStats(),
    picks: {}, pickCount: {}, logs: {},
    eggs: {}, hammer: 'none', hammerTries: 0, hammerBonus: 0,
    clockIn: null, clockOut: null, startTime: 0,
    windowTime: 0, colleagueTalks: {}, logoTaps: 0, floorRides: 0,
    teaCount: 0, slackCount: 0
  };

  function reset(name) {
    for (const k in state) delete state[k];
    Object.assign(state, {
      phase: 'title', name: name || '新同事',
      tasks: { clockin: false, brief: false, armor: false, hammer: false },
      stats: blankStats(), picks: {}, pickCount: {}, logs: {},
      eggs: {}, hammer: 'none', hammerTries: 0, hammerBonus: 0,
      clockIn: null, clockOut: null, startTime: 0,
      windowTime: 0, colleagueTalks: {}, logoTaps: 0, floorRides: 0,
      teaCount: 0, slackCount: 0
    });
  }

  // 修复：choose('clockin') 会先把 tasks.clockin 置真，原来这里看到已完成就直接返回，
  // 打卡时间永远记不上（工牌上显示 --:--）。改成以「有没有记过时间」为准。
  function clockIn(now) { if (state.clockIn) return false; state.tasks.clockin = true; state.clockIn = now; return true; }

  function spotDone(id) { return !!state.picks[id]; }
  function spotCount(id) { return state.pickCount[id] || 0; }

  // 做出选择：返回选项本身与实际生效的属性增量（重复做同一件事收益减半）
  function choose(spotId, optionId) {
    const spot = SPOTS[spotId];
    if (!spot) return null;
    const opt = spot.options.find(function (o) { return o.id === optionId; });
    if (!opt) return null;
    const first = !state.picks[spotId];
    const gain = {};
    for (const k in opt.fx) {
      let v = opt.fx[k];
      if (!first) v = v > 0 ? Math.max(1, Math.round(v * 0.5)) : Math.round(v * 0.5);
      state.stats[k] = Math.max(0, (state.stats[k] || 0) + v);
      gain[k] = v;
    }
    state.picks[spotId] = optionId;
    state.pickCount[spotId] = (state.pickCount[spotId] || 0) + 1;
    if (opt.log) state.logs[opt.log] = (state.logs[opt.log] || 0) + 1;
    if (TEA[spotId]) state.teaCount += 1;
    if (SLACK[spotId + ':' + optionId]) state.slackCount += 1;
    if (spot.main && spotId !== 'hammer') state.tasks[spotId] = true;
    if (spotId === 'hammer') state.hammerBonus = opt.bonus || 0;
    return { opt: opt, gain: gain, first: first, spot: spot };
  }

  function addEgg(id) {
    if (!EGGS[id] || state.eggs[id]) return false;
    state.eggs[id] = true;
    if (id === 'hammer') state.tasks.hammer = true;
    return true;
  }
  function eggCount() { return Object.keys(state.eggs).length; }
  function mainDone() { let n = 0; for (const k in state.tasks) if (state.tasks[k]) n++; return n; }
  function dailyDone() { let n = 0; for (const k of DAILY) if (state.picks[k]) n++; return n; }

  // 举锤上限：主任务 + 胆识 + 体能 + 彩蛋 + 举法加成
  function hammerCeiling() {
    const s = state.stats;
    const v = 0.28 + mainDone() * 0.12 + s.grit * 0.035 + s.vigor * 0.025 + eggCount() * 0.03 + state.hammerBonus;
    return Math.min(1, Math.max(0.35, v));
  }
  function hammerOutcome(progress) {
    const c = hammerCeiling();
    if (progress >= 0.97 && c >= 0.97) return 'lift';
    if (progress >= 0.6 && c >= 0.6) return 'wobble';
    return 'fail';
  }
  function recordHammer(outcome) {
    state.hammerTries += 1;
    const rank = { none: 0, fail: 1, wobble: 2, lift: 3 };
    if (rank[outcome] > rank[state.hammer]) state.hammer = outcome;
    state.tasks.hammer = true;
    addEgg('hammer');
  }

  // ---------- 成就 ----------
  const TESTS = {
    on_time: function () { return state.tasks.clockin; },
    all_main: function () { return mainDone() >= 4; },
    worthy: function () { return state.hammer === 'lift'; },
    first_egg: function () { return eggCount() >= 1; },
    egg_hunter: function () { return eggCount() >= 6; },
    social: function () { return !!(state.colleagueTalks.colleagueA && state.colleagueTalks.colleagueB); },
    tea: function () { return state.teaCount >= 3; },
    slacker: function () { return state.slackCount >= 3; },
    elevator: function () { return state.floorRides >= 4; },
    viewer: function () { return !!state.eggs.window; },
    armor_tech: function () { return state.picks.armor === 'calibrate'; },
    logo: function () { return state.logoTaps >= 5; },
    grit: function () { return state.hammerTries >= 3; },
    perfection: function () { return Object.keys(SPOTS).every(function (k) { return !!state.picks[k]; }); },
    theorist: function () { return mainDone() >= 4 && dailyDone() === 0; }
  };
  function achievements() {
    return ACHIEVEMENTS.map(function (a) { return { id: a.id, name: a.name, desc: a.desc, earned: !!(TESTS[a.id] && TESTS[a.id]()) }; });
  }
  function achCount() { let n = 0; for (const a of achievements()) if (a.earned) n++; return n; }

  // ---------- 英雄结局 ----------
  function hero() {
    const s = state.stats;
    let total = 0;
    for (const k in s) total += s[k];
    if (total < 4) return null;
    let best = null, bs = -1;
    for (const h of HEROES) {
      let sc = 0;
      for (const k in h.w) sc += h.w[k] * (s[k] || 0) / (total + 3);
      if (h.id === 'spidey') sc += eggCount() * 0.02;
      if (sc > bs) { bs = sc; best = h; }
    }
    return best;
  }

  function topLogs(n) {
    const arr = [];
    for (const k in state.logs) arr.push({ text: k, count: state.logs[k] });
    arr.sort(function (a, b) { return b.count - a.count; });
    return arr.slice(0, n);
  }

  function result(now) {
    state.clockOut = now;
    const h = hero();
    const eggs = eggCount(), ach = achCount();
    const score = 50 + 10 * mainDone() + 4 * dailyDone() + 5 * eggs + (state.hammer === 'lift' ? 30 : state.hammer === 'wobble' ? 12 : 0) + 4 * ach;
    const level = Math.min(8, Math.max(1, 1 + Math.floor(score / 22)));
    const grade = score >= 150 ? 'S' : score >= 120 ? 'A' : score >= 95 ? 'B' : 'C';
    const logs = topLogs(4);

    let comment;
    if (!state.tasks.clockin) comment = '没打卡就下班。' + IP.butler + '已经把你的工牌权限降级了。';
    else {
      comment = '主任务 ' + mainDone() + '/4';
      if (logs.length) comment += '，' + logs[0].text + (logs[0].count > 1 ? ' ×' + logs[0].count : '');
      comment += '。';
      if (state.hammer === 'lift') comment += '你举起了雷神之锤，今天大厦的咖啡你请。';
      else if (state.hammer === 'wobble') comment += '锤子动了一毫米，足够让某些人记住你。';
      else if (state.hammer === 'fail') comment += '锤子的事，不着急。';
      else if (state.teaCount >= 3) comment += '茶水间、吧台和厨房都记得你。';
      else if (state.slackCount >= 3) comment += '摸鱼记录已归档。';
    }

    const seed = hashString((state.name || '新同事') + dateKey(now));
    let maxStat = 1;
    for (const k in state.stats) maxStat = Math.max(maxStat, state.stats[k]);
    return {
      name: state.name || '新同事',
      id: 'A-' + String(1000 + (seed % 9000)),
      dept: DEPARTMENTS[seed % DEPARTMENTS.length],
      level: level, grade: grade, score: score,
      hero: h,
      title: h ? h.name + '型 · ' + h.title : '适应期新人',
      comment: comment,
      logs: logs,
      stats: STATS.map(function (s) { return { id: s.id, name: s.name, en: s.en, value: state.stats[s.id], max: maxStat }; }),
      ach: achievements().filter(function (a) { return a.earned; }),
      achCount: ach, achTotal: ACHIEVEMENTS.length,
      eggs: eggs, eggsTotal: Object.keys(EGGS).length,
      clockIn: state.clockIn, clockOut: state.clockOut, hammer: state.hammer, tasks: state.tasks,
      dailyDone: dailyDone(), dailyTotal: DAILY.length
    };
  }

  return {
    state: state, reset: reset, clockIn: clockIn, choose: choose, spotDone: spotDone, spotCount: spotCount,
    addEgg: addEgg, eggCount: eggCount, mainDone: mainDone, dailyDone: dailyDone,
    hammerCeiling: hammerCeiling, hammerOutcome: hammerOutcome, recordHammer: recordHammer,
    achievements: achievements, achCount: achCount, hero: hero, result: result
  };
}

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}
export function dateKey(d) {
  const y = d.getFullYear(), m = d.getMonth() + 1, dd = d.getDate();
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
}
export function hhmm(d) {
  if (!d) return '--:--';
  const h = d.getHours(), m = d.getMinutes();
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}
// 距离上映还有几天（当天算 0 天）
export function daysUntil(dateStr, now) {
  const p = dateStr.split('-').map(Number);
  const target = new Date(p[0], p[1] - 1, p[2]);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}
