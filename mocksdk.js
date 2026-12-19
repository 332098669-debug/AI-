/* ============================================================
   本地数据引擎（替代云端 WorkBuddyCloud SDK）
   与原云 SDK 的 database.from / llm 接口保持一致，
   数据存浏览器 localStorage，纯本机、不联网、不改任何业务代码。
   ============================================================ */
var WorkBuddyCloud = (function(){
  'use strict';
  var LS_KEY = 'wb_local_cloud_v1';
  var PK = { anchor_self: 'start_time', anchor_rival: 'note_id', intel_news: 'key' };
  var store = null;

  function loadStore(){
    var raw = localStorage.getItem(LS_KEY);
    try{ store = raw === null ? { t: {} } : JSON.parse(raw); }catch(e){ throw new Error('本机数据损坏，已停止写入，请先备份原数据'); }
    if(!store || typeof store !== 'object' || !store.t || Array.isArray(store.t)) throw new Error('本机数据库格式不正确，已停止写入');
    if(!store.seeded){
      store.seeded = 1;
      /* 初始设置行（原系统云端自带这一行；本机版首次启动时补上，否则所有设置保存不了） */
      if(!store.t.app_settings || !store.t.app_settings.length){
        store.t.app_settings = [{
          id: 1, space_id: 'main',
          require_report: true, leader_report: true, one_per_day: false,
          leader_can_fill: true, leader_can_tool: false,
          admin_name: 'admin', admin_pwd_hash: '',
          report_template: '', edit_quota: 1, daily_limit: 1,
          bonus_pool: 0, bonus_alloc: '', bonus_period: '',
          bonus_full_att: 200,
          bonus_w_checkin: 40, bonus_w_out: 30, bonus_w_report: 30,
          bonus_locked: false, bonus_payouts: '', bonus_items: '',
          bonus_editors: '', bonus_history: '', bonus_log: '',
          geo_lat: null, geo_lng: null, geo_radius: 500,
          work_start: '09:00', work_end: '18:00',
          xiu_config: { on: false, mode: 'percent' },
          notice_cfg: null, season_cfg: null, badges_cfg: null,
          auto_backup: null, tk_field_cfg: null, ext_cfg: null,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString()
        }];
      }
      /* 初始计分项目（可在「新增打分 → 记分项目设置」里增删改） */
      if(!store.t.score_items || !store.t.score_items.length){
        var base = [['出勤', 1], ['打卡', 2], ['日评', 3], ['贡献分', 4], ['劳动分', 5]];
        store.t.score_items = base.map(function(x, i){
          return { id: i + 1, space_id: 'main', name: x[0], kind: 'count', max_value: x[0] === '打卡' ? 2 : 5, min_value: 0,
                   sort_no: x[1], enabled: true, color_idx: i, created_at: new Date().toISOString() };
        });
      }
      saveStore();
    }
    // 名单与权限升级，仅执行一次；不覆盖既有成员、密码、考勤或打分记录。
    var roster = typeof WB_LOCAL_ROSTER !== 'undefined' ? WB_LOCAL_ROSTER : [];
    if(Array.isArray(roster) && roster.length && !store.local_roster_v3){
      var mt = store.t.members || (store.t.members = []);
      var have = new Map();
      mt.forEach(function(m){ if((m.space_id || 'main') === 'main'){ if(!m.space_id) m.space_id='main'; have.set(String(m.name).trim(),m); } });
      roster.forEach(function(n){
        n=String(n).trim(); if(!n) return;
        if(have.has(n)){ var existing=have.get(n); if(existing.deleted_at) existing.deleted_at=null; return; }
        var m={id:nextId(mt),space_id:'main',name:n,group_name:'',pwd_hash:'',color_idx:mt.length%12,deleted_at:null,created_at:new Date().toISOString()};
        mt.push(m); have.set(n,m);
      });
      var setting=(store.t.app_settings || []).find(function(s){ return (s.space_id || 'main') === 'main'; });
      if(!setting) throw new Error('主空间设置不存在，名单升级已停止');
      if(!setting.space_id) setting.space_id='main';
      var cfg=setting.ext_cfg;
      if(typeof cfg==='string'){ try{cfg=JSON.parse(cfg);}catch(e){throw new Error('权限配置损坏，请先备份');} }
      if(!cfg || typeof cfg!=='object' || Array.isArray(cfg)) cfg={};
      if(!cfg.roleMatrix || typeof cfg.roleMatrix!=='object' || Array.isArray(cfg.roleMatrix)) cfg.roleMatrix={};
      [['谢云','principal'],['杨正','superadmin']].forEach(function(pair){
        var m=have.get(pair[0]); if(m && !m.deleted_at) cfg.roleMatrix[String(m.id)]=pair[1];
      });
      setting.ext_cfg=JSON.stringify(cfg);
      store.local_roster_v3=true;
      store.local_roster_v2=true;
      saveStore();
    }
    return store;
  }
  function saveStore(){
    try{ localStorage.setItem(LS_KEY, JSON.stringify(store)); }catch(e){ store = null; throw new Error('本机存储写入失败：空间不足或浏览器禁止存储，请先导出备份。'); }
  }
  function clone(v){
    if(v === undefined) return undefined;
    try{ return JSON.parse(JSON.stringify(v)); }catch(e){ return v; }
  }
  function rowsOf(t){
    var s = store || loadStore();
    if(!s.t[t]) s.t[t] = [];
    return s.t[t];
  }
  function sameVal(a, b){
    if(a == null && b == null) return true;
    if(a == null || b == null) return false;
    if(typeof a === 'object' || typeof b === 'object') return JSON.stringify(a) === JSON.stringify(b);
    if(typeof a === 'number' && typeof b === 'number') return a === b;
    return String(a) === String(b);
  }
  function numOrNull(v){
    if(typeof v === 'number') return v;
    if(typeof v === 'string' && v !== '' && !isNaN(Number(v))) return Number(v);
    return null;
  }
  function cmpVal(a, b){
    var na = numOrNull(a), nb = numOrNull(b);
    if(na !== null && nb !== null) return na < nb ? -1 : (na > nb ? 1 : 0);
    var sa = a == null ? '' : String(a), sb = b == null ? '' : String(b);
    return sa < sb ? -1 : (sa > sb ? 1 : 0);
  }
  function hasDeep(hay, needle){
    if(needle == null) return true;
    if(Array.isArray(hay)){
      if(Array.isArray(needle)){ return needle.every(function(n){ return hay.some(function(h){ return sameVal(h, n) || hasDeep(h, n); }); }); }
      return hay.some(function(h){ return sameVal(h, needle) || hasDeep(h, needle); });
    }
    if(hay && typeof hay === 'object' && needle && typeof needle === 'object'){
      return Object.keys(needle).every(function(k){ return hasDeep(hay[k], needle[k]); });
    }
    return String(hay == null ? '' : hay).indexOf(String(needle)) >= 0;
  }
  function passFilter(row, f){
    var v = row[f.col];
    switch(f.type){
      case 'eq': return sameVal(v, f.val);
      case 'neq': return !sameVal(v, f.val);
      case 'gt': return cmpVal(v, f.val) > 0;
      case 'gte': return cmpVal(v, f.val) >= 0;
      case 'lt': return cmpVal(v, f.val) < 0;
      case 'lte': return cmpVal(v, f.val) <= 0;
      case 'in': return (f.val || []).some(function(x){ return sameVal(v, x); });
      case 'is': return f.val === null ? (v == null) : sameVal(v, f.val);
      case 'contains': return hasDeep(v, f.val);
      case 'match': return Object.keys(f.val || {}).every(function(k){ return sameVal(row[k], f.val[k]); });
      default: return true;
    }
  }
  function project(row, cols){
    if(!cols || cols === '*') return clone(row);
    var parts = String(cols).split(',').map(function(x){ return x.trim(); }).filter(Boolean);
    if(!parts.length) return clone(row);
    var o = {};
    parts.forEach(function(p){
      var nm = p.split(' ')[0];
      if(Object.prototype.hasOwnProperty.call(row, nm)) o[nm] = clone(row[nm]);
    });
    return o;
  }
  function nextId(table){
    var m = 0;
    table.forEach(function(r){ var n = Number(r.id); if(!isNaN(n) && n > m) m = n; });
    return m + 1;
  }

  function makeBuilder(tableName){
    var st = { op: null, cols: null, filters: [], orders: [], limit: null, payload: null, onConflict: null, single: null, executed: false, result: null };
    var p = {};

    function exec(){
      if(st.executed) return st.result;
      st.executed = true;
      var table;
      var pk = PK[tableName] || 'id';
      var op = st.op || 'select';
      var res;
      try{
        loadStore();
        table = rowsOf(tableName);
        if(op === 'insert'){
          var arr = Array.isArray(st.payload) ? st.payload : [st.payload];
          var inserted = [];
          arr.forEach(function(item){
            var obj = clone(item) || {};
            if(pk === 'id'){
              if(obj.id == null || obj.id === '' || table.some(function(r){ return sameVal(r.id, obj.id); })){
                obj.id = nextId(table);
              }
            }
            table.push(obj);
            inserted.push(clone(obj));
          });
          saveStore();
          res = { data: st.cols !== null ? (st.single ? inserted[0] || null : inserted.map(function(r){ return project(r, st.cols); })) : null, error: null };
        }else if(op === 'upsert'){
          var uarr = Array.isArray(st.payload) ? st.payload : [st.payload];
          var keyCols = st.onConflict ? String(st.onConflict).split(',').map(function(x){ return x.trim(); }) : [pk];
          var ups = [];
          uarr.forEach(function(item){
            var obj = clone(item) || {};
            var hit = null;
            for(var i = 0; i < table.length; i++){
              if(keyCols.every(function(k){ return table[i][k] != null && sameVal(table[i][k], obj[k]); })){ hit = table[i]; break; }
            }
            if(hit){
              Object.keys(obj).forEach(function(k){ hit[k] = obj[k]; });
              ups.push(clone(hit));
            }else{
              if(pk === 'id' && (obj.id == null || obj.id === '')) obj.id = nextId(table);
              table.push(obj);
              ups.push(clone(obj));
            }
          });
          saveStore();
          res = { data: st.cols !== null ? (st.single ? ups[0] || null : ups.map(function(r){ return project(r, st.cols); })) : null, error: null };
        }else if(op === 'update'){
          var upd = [];
          table.forEach(function(r){
            if(st.filters.every(function(f){ return passFilter(r, f); })){
              Object.keys(st.payload || {}).forEach(function(k){ r[k] = clone(st.payload[k]); });
              upd.push(clone(r));
            }
          });
          saveStore();
          res = { data: st.cols !== null ? (st.single ? upd[0] || null : upd.map(function(r){ return project(r, st.cols); })) : null, error: null };
        }else if(op === 'delete'){
          var kept = [], del = [];
          table.forEach(function(r){
            if(st.filters.every(function(f){ return passFilter(r, f); })) del.push(clone(r));
            else kept.push(r);
          });
          store.t[tableName] = kept;
          saveStore();
          res = { data: st.cols !== null ? del.map(function(r){ return project(r, st.cols); }) : null, error: null };
        }else{
          var list = table.filter(function(r){ return st.filters.every(function(f){ return passFilter(r, f); }); });
          if(st.orders.length){
            list = list.slice().sort(function(a, b){
              for(var i = 0; i < st.orders.length; i++){
                var o = st.orders[i];
                var c = cmpVal(a[o.col], b[o.col]);
                if(c !== 0) return o.asc === false ? -c : c;
              }
              return 0;
            });
          }
          if(st.limit != null && st.limit >= 0) list = list.slice(0, st.limit);
          var out = list.map(function(r){ return project(r, st.cols || '*'); });
          if(st.single === 'single'){
            if(!out.length) res = { data: null, error: { code: 'PGRST116', message: 'no rows returned' } };
            else if(out.length !== 1) res = { data:null, error:{code:'PGRST116', message:'expected exactly one row'} };
            else res = { data: out[0], error: null };
          }else if(st.single === 'maybe'){
            res = out.length > 1 ? {data:null,error:{code:'PGRST116',message:'expected at most one row'}} : { data: out.length ? out[0] : null, error: null };
          }else{
            res = { data: out, error: null };
          }
        }
      }catch(e){
        res = { data: null, error: { message: (e && e.message) || String(e) } };
      }
      st.result = res;
      return res;
    }

    function filter(type){
      return function(col, val){ st.filters.push({ type: type, col: col, val: val }); return p; };
    }

    p.select = function(cols){
      if(st.op === 'insert' || st.op === 'update' || st.op === 'delete' || st.op === 'upsert'){
        st.cols = cols == null ? '*' : cols;
      }else{
        st.op = 'select';
        st.cols = cols == null ? '*' : cols;
      }
      return p;
    };
    p.insert = function(payload){ st.op = 'insert'; st.payload = payload; return p; };
    p.upsert = function(payload, opts){ st.op = 'upsert'; st.payload = payload; st.onConflict = opts && opts.onConflict; return p; };
    p.update = function(payload){ st.op = 'update'; st.payload = payload; return p; };
    p.delete = function(){ st.op = 'delete'; return p; };
    p.eq = filter('eq');
    p.neq = filter('neq');
    p.gt = filter('gt');
    p.gte = filter('gte');
    p.lt = filter('lt');
    p.lte = filter('lte');
    p.in = filter('in');
    p.is = filter('is');
    p.contains = filter('contains');
    p.match = function(values){ st.filters.push({type:'match', val:values}); return p; };
    p.filter = filter('eq');
    p.order = function(col, opts){
      var asc = true;
      if(opts && typeof opts === 'object' && opts.ascending === false) asc = false;
      st.orders.push({ col: col, asc: asc });
      return p;
    };
    p.limit = function(n){ st.limit = Number(n); return p; };
    p.single = function(){ st.single = 'single'; return p; };
    p.maybeSingle = function(){ st.single = 'maybe'; return p; };
    p.then = function(onF, onR){
      return Promise.resolve().then(function(){ return exec(); }).then(onF, onR);
    };
    p.catch = function(onR){
      return Promise.resolve().then(function(){ return exec(); }).catch(onR);
    };
    p.finally = function(fn){
      return Promise.resolve().then(function(){ return exec(); }).finally(fn);
    };
    return p;
  }

  /* ---------- 本地会议纪要整理（离线版不依赖云端大模型） ---------- */
  function localMinutes(text){
    var raw = String(text || '').replace(/\r/g, '').split(/\n/).map(function(x){ return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    var title = '', participants = [], points = [], decisions = [], todos = [], risks = [];
    var seen = {};
    function uniqPush(arr, v){ v = String(v || '').trim(); if(!v || seen[arr.length + '|' + v]) return; if(arr.indexOf(v) < 0) arr.push(v); }
    function strip(s){ return s.replace(/^\s*(?:[-•*·]|\(?\d{1,2}\)?[\.、．\)）:：]?|[一二三四五六七八九十]+[、\.．])\s*/, '').trim(); }
    function addPerson(name){
      name = String(name || '').replace(/(?:等|等人|及其他)$/,'').trim();
      if(name && name.length <= 12 && participants.indexOf(name) < 0) participants.push(name);
    }
    raw.forEach(function(line, idx){
      /* 表头信息 */
      var hm = line.match(/^(?:会议主题|主题|会议名称|标题)[：:]\s*(.+)$/);
      if(hm){ title = hm[1].trim(); return; }
      var pm = line.match(/^(?:参会人员|参会人|参与人员|与会人员|出席人员|出席|人员)[：:]\s*(.+)$/);
      if(pm){ pm[1].split(/[、，,;；\/\s]+/).forEach(addPerson); return; }
      if(/^(?:会议时间|时间|日期|会议地点|地点|主持人|记录人|会议记录)[：:]/.test(line)) return;
      var s = strip(line);
      if(!s) return;
      if(idx === 0 && !title && s.length <= 30 && /会|讨论|沟通|复盘|评审|晨会|周会|例会/.test(s) && !/[：:，,]/.test(s)){ title = s; return; }
      var m = s.match(/^(结论|决定|决议|确定|已定|达成一致|共识)[：:、\s]*(.+)$/);
      if(m){ decisions.push(m[2].trim()); return; }
      var m3 = s.match(/^(风险|问题|阻塞|待确认|分歧|注意|隐患)[：:、\s]*(.+)$/);
      if(m3){ risks.push(m3[2].trim()); return; }
      var m2 = s.match(/^(?:待办|任务|行动项|跟进|下一步)[：:、\s]*(.+)$/);
      if(m2) s = m2[1];
      /* 含负责人/时间/交付物的条目 → 待办 */
      var todoLike = !!m2 || /(负责|牵头|跟进|完成|提交|整理|准备|对接|落实|输出|上线|交付|确认)/.test(s);
      if(todoLike){
        var body = s, who = '', when = '';
        var wm = body.match(/([\u4e00-\u9fa5]{2,4}|[A-Za-z]{2,12})(?:负责|来负责|牵头|跟进|落实)/) || body.match(/由([\u4e00-\u9fa5]{2,4}|[A-Za-z]{2,12})/);
        if(wm){ who = wm[1]; body = body.replace(wm[0], ''); addPerson(who); }
        var tm = body.match(/(?:\d{4}年)?\d{1,2}月\d{1,2}(?:日|号)?(?:前|之前|以内|内)?|(?:本|下)?周[一二三四五六日天](?:前|之前)?|明天|今天|本周[一二三四五六日天]?(?:前|内)?|下周[一二三四五六日天]?(?:前|内)?|月底前?|年底前?|\d{1,2}点(?:前|之前)?/);
        if(tm){ when = tm[0]; body = body.replace(tm[0], ''); }
        body = body.replace(/^[，,：:\s、]+|[，,。；;\s]+$/g, '');
        if(body || who) todos.push({ what: body || s, who: who, when: when });
        return;
      }
      if(title && !points.length && raw.length === 1) return;
      if(points.indexOf(s) < 0) points.push(s);
    });
    if(!title && points.length){
      var cand = points[0].replace(/[，,。.;；].*$/, '');
      title = cand.length > 22 ? cand.slice(0, 22) : cand;
    }
    if(!title) title = raw.length ? raw[0].slice(0, 22) : '会议纪要';
    return JSON.stringify({
      title: title,
      participants: participants,
      points: points.slice(0, 12),
      decisions: decisions,
      todos: todos.slice(0, 12),
      risks: risks
    });
  }

  function llmChat(messages){
    var sys = '', user = '';
    (messages || []).forEach(function(m){
      if(m && m.role === 'system') sys += String(m.content || '');
      if(m && m.role === 'user') user = String(m.content || '');
    });
    if(/会议纪要|会议纪要助手/.test(sys)){
      return localMinutes(user);
    }
    return '离线版未接入云端大模型：会议纪要仍可用（本地整理），其他 AI 能力暂不可用。';
  }

  function validateTables(tables){
    if(!tables || typeof tables !== 'object' || Array.isArray(tables)) throw new Error('备份表格式不正确');
    Object.keys(tables).forEach(function(t){
      if(!/^[a-z][a-z0-9_]*$/.test(t) || ['constructor','prototype','__proto__'].indexOf(t)>=0 || !Array.isArray(tables[t])) throw new Error('无效数据表：'+t);
      var seen = new Set();
      tables[t].forEach(function(row){
        if(!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('无效数据行：'+t);
        var key = row[PK[t] || 'id'];
        if(key == null || key === '' || seen.has(String(key))) throw new Error('主键缺失或重复：'+t);
        seen.add(String(key));
      });
    });
  }
  return {
    snapshotTables: function(){ return clone(loadStore().t); },
    restoreTables: function(tables, replace){
      validateTables(tables);
      loadStore();
      var next = clone(store);
      next.t = replace ? clone(tables) : Object.assign(next.t, clone(tables));
      if(!Array.isArray(next.t.app_settings) || !next.t.app_settings.some(function(r){return r.space_id === 'main';})) throw new Error('备份缺少主空间设置');
      // 单次写入：失败时原始数据不变，避免先清表后导入导致半恢复。
      store = next;
      saveStore();
    },
    createWorkBuddyCloud: function(){
      return {
        database: { from: function(table){ return makeBuilder(table); } },
        llm: {
          chat: {
            completions: {
              create: function(params){
                var out = '';
                try{ out = llmChat((params && params.messages) || []); }catch(e){ out = ''; }
                var chunks = out.match(/[\s\S]{1,48}/g) || [''];
                var i = 0;
                return {
                  [Symbol.asyncIterator]: function(){
                    return {
                      next: function(){
                        if(i >= chunks.length) return Promise.resolve({ done: true, value: undefined });
                        var v = { choices: [{ delta: { content: chunks[i++] } }] };
                        return Promise.resolve({ done: false, value: v });
                      }
                    };
                  }
                };
              }
            }
          }
        }
      };
    }
  };
})();
