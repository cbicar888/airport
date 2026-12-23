/* 雙北機場接送報價：貼上客人填的訊息 → 自動解析 → 小車／大車兩種報價，行李太多時提醒報大車 */
(function () {
  'use strict';
  var root = document.getElementById('rideRoot');
  var GAS = 'https://script.google.com/macros/s/AKfycbwNxd1BkqOeH5FQOqA3biPO-Dg7O51-Df9LrjE5Xj4eHd9ZUf8hn2x1srfDAPEaw5xvAg/exec';
  var SEED_TYPES = ['一般', '阿法車款', '達信'];           // 還沒存過價格設定時的預設價格組；之後在「⚙️ 價格設定」自由新增、刪除
  // 價格組＝客人類別：「一般」固定存在，其餘照價格設定裡的清單
  function types() { var ks = Object.keys(C.prices || {}); if (!ks.length) return SEED_TYPES.slice(); return ['一般'].concat(ks.filter(function (k) { return k !== '一般'; })); }
  var C = { dtpl: '', drivers: [], prices: {}, tpl: '', list: [], ok: false, err: '', type: '全部', q: '', open: '' };
  var PIN = ''; try { PIN = localStorage.getItem('cbi_ride_pin') || ''; } catch (e) {}
  /* ====== 價格與規則（要調整只改這裡）====== */
  var CARS = [
    { id: 'sedan', name: '豪華轎車（五人座）', short: '轎車', pick: 1200, drop: 1000, icon: '🚗' },
    { id: 'van', name: '豪華商務車（7~9人座）', short: '商務車', pick: 1700, drop: 1500, icon: '🚐' }
  ];
  var FEE = { night: 200, seat: 200, sign: 200, kmRate: 20, kmMin: 10, round: 100 };
  var NIGHT_FROM = 22 * 60, NIGHT_TO = 7 * 60;           // 22:00～07:00（含頭尾）
  // 行李占位點數（大行李箱=1），行李袋=0.2
  var LUG = { large: 1, fat: 1.5, mid: 0.7, small: 0.4, bag: 0.2, petbag: 0.3, petcart: 1 };
  var SEDAN_CAP = 4.4, VAN_CAP = 8, SEDAN_PEOPLE = 4;   // 五人座要扣掉司機，乘客最多 4 人；行李以 Yaris Cross 為基準：約 4 個 30 吋 + 2 個行李袋（Tucson L 後車廂更大，若實際放得下更多，把 SEDAN_CAP 調高）
  var LUG_NAME = { large: '28吋以上', mid: '22~26吋', small: '20吋以下', fat: '胖胖箱', bag: '手提袋', petbag: '寵物外出袋', petcart: '寵物推車/籠' };
  var FORM = '您好～麻煩您提供以下資訊，以便我們為您安排合適的車輛及報價，謝謝！\n\n姓名：\n聯絡電話：\n搭車日期：\n搭車時間（請使用24小時制）：\n上車地址：\n下車地點：\n航班編號：\n乘車人數：\n大人：\n小孩：\n兒童安全座椅／增高墊需求：\n—————————————\n行李數量（請依照種類分開填寫）：\n28吋以上（大型行李箱）：\n22～26吋（中型行李箱）：\n20吋以下（小型行李箱）：\n胖胖箱（加厚／加大型行李箱）：\n手提行李袋：\n寵物外出袋／寵物行李袋：\n寵物推車／寵物運輸籠：\n其他備註或特殊需求：';
  var PRICELIST = '您好～以下為雙北地區機場接送報價，提供您參考😊\n\n【不指定豪華轎車(五人座)】\n・送機：NT$1,000\n・接機：NT$1,200\n【不指定豪華商務車(7~9人座)】\n・送機：NT$1,500\n・接機：NT$1,700\n\n【目前優惠活動】\n來回接送機同時預約，現折 NT$100！\n\n【額外費用說明】\n◆ 夜間加成：22:00～07:00，每趟加收 NT$200。\n◆ 兒童安全座椅／增高墊：每個每趟加收 NT$200。\n◆ 舉牌服務：每趟加收 NT$200。\n◆ 行程加點：依各點之間的距離計費，每公里加收 NT$20；未滿 10 公里以 10 公里計算。\n\n如有預訂需求，歡迎提前與我們聯繫，並提供搭乘日期、時間及接送地點，讓小幫手為您安排車輛！\n\n感謝您的詢問，期待為您服務！';

  var NT = ['台北', '臺北', '新北'];
  // 客人常常只寫行政區、不寫縣市：這些區名單獨出現就算雙北；容易和路名搞混的（中山、信義…）要寫成「○○區」才算
  var BARE = '板橋|三重|中和|永和|新莊|新店|土城|蘆洲|樹林|汐止|鶯歌|三峽|淡水|瑞芳|五股|泰山|林口|深坑|石碇|坪林|三芝|八里|平溪|雙溪|貢寮|萬里|烏來|萬華|士林|北投|內湖|南港|松山|大安|天母|信義區|中正區|大同區|中山區|文山區|金山區|石門區';
  var DIST = BARE;
  var OTHER = /基隆|桃園|新竹|苗栗|台中|臺中|彰化|南投|雲林|嘉義|台南|臺南|高雄|屏東|宜蘭|花蓮|台東|臺東|澎湖|金門|連江/;
  var AIRPORT = /機場|桃機|桃園國際|TPE|Taoyuan|航廈|Terminal/i;

  var S = { group: '', view: 'quote', text: '', dirs: {}, zoneForce: false, seats: null, sign: false, km: 0, round: null, nightBack: false, p: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return 'NT$' + n.toLocaleString('en-US'); }
  var CN = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10 };
  function num(v) { // 回傳數字；沒有可辨識的數字回傳 null
    v = String(v || '').trim();
    if (!v) return null;
    if (/^(無|无|沒有|没有|不用|不需要|不需|no|none|n\/a|-+|—+|x)$/i.test(v)) return 0;
    var m = v.match(/\d+/); if (m) return parseInt(m[0], 10);
    m = v.match(/[零〇一二兩两三四五六七八九十]+/);
    if (m) { var t = m[0]; if (t === '十') return 10; if (t.length === 2 && t[0] === '十') return 10 + CN[t[1]]; if (t.length === 2 && t[1] === '十') return CN[t[0]] * 10; return CN[t[0]]; }
    return null;
  }
  // 兒童座椅數量：有寫數字才算；「不需要／否／無」＝0；沒寫就是 0（預設不收費）
  function seatCount(raw, mentioned) {
    raw = String(raw || '').trim(); if (!raw) return 0;
    var d = raw.match(/\d+/); if (d) return parseInt(d[0], 10);
    var cn = raw.match(/[一二兩两三四五六七八九十]/); if (cn && !/不|否|無|沒|没|免/.test(raw)) return CN[cn[0]] || 0;
    if (/不|否|無|无|沒|没|免|^(no|n|x|-+)$/i.test(raw)) return 0;
    if (/需要|要|有|是|yes|^y$/i.test(raw)) return 1;
    return mentioned ? 1 : 0;
  }
  var PERIOD = '(?:上午|下午|中午|晚上|早上|凌晨|AM|PM)';
  // 認得：14:30、2:30pm、下午2點、中午12點、晚上8點半、下午14.15（小數點寫法一定要有上午／下午等字）
  function parseTime(v, loose) {
    v = String(v || '').trim(); if (!v) return null;
    var pm = /下午|晚上|PM|p\.m/i.test(v), am = /上午|早上|凌晨|AM|a\.m/i.test(v), noon = /中午/.test(v), per = pm || am || noon;
    var m = v.match(/(\d{1,2})\s*(?:[:：]\s*(\d{2})|點\s*(?:(\d{1,2})\s*分?)?\s*(半)?|h\s*(\d{2})?|\.(\d{2}))/i), h, mi;
    if (m) {
      if (m[6] && !per) m = null;   // 12.27 這種可能是日期，沒有上午／下午就不當時間
    }
    if (m) { h = parseInt(m[1], 10); mi = parseInt(m[2] || m[3] || m[5] || m[6] || (m[4] ? 30 : 0), 10); }
    else if (loose && (m = v.match(/\b(\d{2})(\d{2})\b/))) { h = parseInt(m[1], 10); mi = parseInt(m[2], 10); }
    else return null;
    if (pm && h < 12) h += 12; if (am && h === 12) h = 0; if (noon && h >= 1 && h <= 5) h += 12;
    if (h > 24 || mi > 59) return null;
    return (h % 24) * 60 + mi;
  }
  function hhmm(t) { return ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60)).slice(-2); }
  function parseDate(v) { // 支援 2026/12/25、116/1/9（民國）、12/25
    var m = String(v || '').match(/(\d{2,4})\s*[\/.\-年]\s*(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
    if (m) { var y = parseInt(m[1], 10); if (y < 200) y += 1911; return y + '/' + ('0' + m[2]).slice(-2) + '/' + ('0' + m[3]).slice(-2); }
    m = String(v || '').match(/(\d{1,2})\s*[\/月]\s*(\d{1,2})/);
    return m ? ('0' + m[1]).slice(-2) + '/' + ('0' + m[2]).slice(-2) : '';
  }
  function finishTrip(t) {
    t.lug = t.lug || {}; t.lugPts = 0; t.lugN = 0;
    Object.keys(t.lug).forEach(function (k) { if (t.lug[k] > 0) { t.lugPts += t.lug[k] * LUG[k]; t.lugN += t.lug[k]; } else delete t.lug[k]; });
    var fa = AIRPORT.test(t.from || ''), ta = AIRPORT.test(t.to || '');
    var hint = t.dir; t.dir = fa && !ta ? 'pick' : ta && !fa ? 'drop' : (hint || '');
    if (t.dir === 'pick' && t.from && !t.to) { /* 自由格式：只有一個地址 */ }
    t.other = t.addr != null ? t.addr : (t.dir === 'pick' ? t.to : t.dir === 'drop' ? t.from : (t.from || '') + ' ' + (t.to || ''));
    return t;
  }
  // 行李文字：「30x1, 28x2, 26x1, 登機箱x1 (無胖胖箱)」「2件28吋」「28吋×2」「胖胖箱1」都認；「無胖胖箱」不算
  function parseLugText(str) {
    var L = { large: 0, mid: 0, small: 0, fat: 0, bag: 0, petbag: 0, petcart: 0 }, tx = String(str || '');
    tx = tx.replace(/(?:無|沒有|没有|不含|不用)\s*(?:胖胖箱|手提|行李|登機箱|行李袋|背包)[^\s,，、;；)）]{0,3}/g, ' ');
    function size(sz, n) { sz = parseInt(sz, 10); L[sz >= 28 ? 'large' : sz >= 22 ? 'mid' : 'small'] += n; }
    tx = tx.replace(/(\d{2})\s*(?:吋|寸|")?\s*[xX×*]\s*(\d+)/g, function (a, z, n) { size(z, parseInt(n, 10)); return ' '; });
    tx = tx.replace(/(\d+|[一二兩两三四五六七八九十])\s*(?:件|個|个|只|顆|箱)?\s*(\d{2})\s*吋/g, function (a, n, z) { size(z, num(n) || 1); return ' '; });
    tx = tx.replace(/(\d{2})\s*吋/g, function (a, z) { size(z, 1); return ' '; });
    tx = tx.replace(/(?:登機箱|登機行李|carry[- ]?on)\s*[xX×*]?\s*(\d+)?/ig, function (a, n) { L.small += n ? parseInt(n, 10) : 1; return ' '; });
    tx = tx.replace(/胖胖箱\s*[xX×*]?\s*(\d+)?/g, function (a, n) { L.fat += n ? parseInt(n, 10) : 1; return ' '; });
    var bm = tx.match(/(?:手提行李?袋?|行李袋|背包|側背包)\s*[xX×*]\s*(\d+)/) || tx.match(/(\d+|[一二兩两三四五六七八九十])\s*(?:件|個|个)?\s*(?:手提|行李袋|背包|側背包)/);
    if (bm) L.bag += num(bm[1]) || 1; else if (/手提|行李袋|背包/.test(tx)) L.bag += 1;
    if (!L.large && !L.mid && !L.small && !L.fat) { var g = tx.match(/(\d+|[一二兩两三四五六七八九十])\s*(?:件|個|个|只|顆)?\s*(?:大)?行李(?!袋)/); if (g) L.large += num(g[1]) || 0; }
    return L;
  }
  // 「預計 12.30 可以出關」：接機用出關時間當取車時間
  function outTime(str) {
    var m = String(str || '').match(new RegExp('(?:預計|約|大約)?\\s*(' + PERIOD + '?\\s*\\d{1,2}\\s*(?:[:：]\\s*\\d{2}|點\\s*(?:\\d{1,2}\\s*分?)?\\s*半?|\\.\\d{2}))\\s*(?:左右|可以|即可)?\\s*出關', 'i'));
    return m ? parseTime(m[1].replace(/(\d)\.(\d{2})/, '$1:$2')) : null;
  }
  // 表單格式（欄位：內容）
  function parseForm(kv, extra) {
    extra = extra || { text: '', dir: '' };
    function get(re) { for (var i = 0; i < kv.length; i++) if (re.test(kv[i][0])) return kv[i][1]; return ''; }
    function getNE(re) { for (var i = 0; i < kv.length; i++) if (re.test(kv[i][0]) && kv[i][1]) return kv[i][1]; return ''; }
    var t = { name: getNE(/姓名|^名字|^Name|^聯絡人|^旅客/i), phone: getNE(/電話|手機|Phone|聯絡方式/i), date: parseDate(getNE(/日期/)) || getNE(/日期/), timeRaw: getNE(/搭車時間|上車時間|接送時間|用車時間|出發時間|^時間|時間/), from: getNE(/上車|報到地|集合|出發地|起點/), to: getNE(/下車|目的地|到達地|終點|送達/), flight: getNE(/航班/), note: getNE(/備註|特殊需求/) };
    t.time = outTime(t.timeRaw); if (t.time == null) t.time = parseTime(t.timeRaw, true);
    // 「聯絡人/電話：林以芃 0918081133」：同一欄同時有姓名和電話
    var pv = getNE(/電話|手機|Phone|聯絡方式/i), pm2 = pv.match(/\+?\d[\d\-\s]{7,}\d/);
    if (pm2) { t.phone = pm2[0].trim(); var rest = pv.replace(pm2[0], '').replace(/[,，、\s]+/g, ' ').trim(); if (rest && !t.name) t.name = rest; }
    else if (pv) t.phone = pv;
    if (t.name) { t.name = t.name.replace(/\+?\d[\d\-\s]{7,}\d/, '').trim(); }
    // 沒有冒號的行（例如「11/10」「PM 13:30」「JX205 16:20」）：補日期、時間、航班
    if (!t.date) t.date = parseDate(t.timeRaw) || parseDate(extra.text) || '';
    if (t.time == null) { var tl = extra.lines.filter(function (l) { return !/[A-Za-z]{2}\s?\d{2,4}\s+\d{1,2}:\d{2}/.test(l); }).map(function (l) { return parseTime(l); }).filter(function (x) { return x != null; }); if (tl.length) { t.time = tl[0]; t.timeRaw = hhmm(tl[0]); } }
    if (!t.flight) { var fre2 = /(?:^|[^A-Za-z0-9])([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{2,4})(?![\d:：])/g, fm2; while ((fm2 = fre2.exec(extra.text))) { if (/^(AM|PM)$/i.test(fm2[1])) continue; t.flight = fm2[1] + fm2[2]; break; } }
    t.dir = extra.dir || '';
    var total = num(getNE(/乘車人數|乘坐人數|乘客|人數/)), adult = num(get(/^大人/)), kid = num(get(/^小孩|^兒童(?!安全)/));
    var pv2n, pv2 = getNE(/乘車人數|乘坐人數|乘客|人數/), pv2n = pv2.replace(/[（(][^）)]*[）)]/g, ' '), am2 = pv2n.match(/大人\s*(\d+)/) || pv2n.match(/(\d+)\s*大/), km2 = pv2n.match(/(?:小孩|兒童|小朋友)\s*(\d+)/) || pv2n.match(/(\d+)\s*小/);
    if (am2) adult = parseInt(am2[1], 10); if (km2) kid = parseInt(km2[1], 10);
    if (am2 || km2) total = null;
    t.adult = adult; t.kid = kid;
    t.people = total != null && total > 0 ? total : ((adult || 0) + (kid || 0)) || null;
    var seatRaw = ''; kv.forEach(function (k) { if (!seatRaw && k[1] && /安全座椅|增高墊/.test(k[0].replace(/[（(].*$/, ''))) seatRaw = k[1]; });   // 只看「欄位名稱」本身是座椅的；「乘車人數（…是否需要安全座椅）」這種人數欄不算 t.seatRaw = seatRaw;
    t.seats = seatCount(seatRaw, false); t.seatGuess = false;
    t.lug = { large: num(get(/28吋|大型行李/)), mid: num(get(/22|中型行李/)), small: num(get(/20吋|小型行李/)), fat: num(get(/胖胖/)), bag: num(get(/手提/)), petbag: num(get(/寵物外出|寵物行李袋/)), petcart: num(get(/寵物推車|運輸籠/)) };
    Object.keys(t.lug).forEach(function (k) { t.lug[k] = t.lug[k] || 0; });
    if (!Object.keys(t.lug).some(function (k) { return t.lug[k] > 0; })) { var lv = getNE(/行李/); if (lv) t.lug = parseLugText(lv); }
    if (!Object.keys(t.lug).some(function (k) { return t.lug[k] > 0; })) { var pl = getNE(/乘車人數|乘坐人數|乘客|人數/); if (pl) { var L2 = parseLugText(pl); if (Object.keys(L2).some(function (k) { return L2[k] > 0; })) t.lug = L2; } }
    return finishTrip(t);
  }
  // 自由格式：像「送機 116/1/9(六) AM04:15 新北市板橋區…，接2大人+2件28吋行李 ->第一航廈 虎航IT236」
  function parseFree(block) {
    var t = {}, flat = block.replace(/\n/g, ' ');
    var ph = flat.match(/(?:\+?886[-\s]?)?0?9\d{2}[-\s]?\d{3}[-\s]?\d{3}/); t.phone = ph ? ph[0] : '';
    var k = flat.match(/(送機|接機|送|接)/); t.dir = k ? (k[1][0] === '送' ? 'drop' : 'pick') : '';
    t.date = parseDate(flat);
    // 接機優先用「預計 12.30 可以出關」這種出關時間；沒有再用第一個看得懂的時間
    var TOK = '(' + PERIOD + '?\\s*\\d{1,2}\\s*(?:[:：]\\s*\\d{2}|點\\s*(?:\\d{1,2}\\s*分?)?\\s*半?|\\.\\d{2}))';
    var tm = flat.match(new RegExp('(?:預計|約|大約)?\\s*' + TOK + '\\s*(?:左右|可以|即可)?\\s*出關', 'i'));
    t.time = tm ? parseTime(tm[1].replace(/(\d)\.(\d{2})/, '$1:$2')) : null; t.timeRaw = tm ? tm[1].trim() : '';
    if (t.time == null) { var gre = new RegExp(TOK, 'ig'), gm; while ((gm = gre.exec(flat))) { var tv = parseTime(gm[1]); if (tv != null) { t.time = tv; t.timeRaw = gm[1].trim(); break; } } }
    var ad = flat.match(/(?:[台臺新]北市|[一-龥]{2}[市縣])[^\s，,;；。]*/); t.addr = ad ? ad[0] : '';
    if (!t.addr) { var d2 = flat.match(new RegExp('(?:' + BARE + ')[^\\s，,;；。]*')) || flat.match(/[一-龥]{1,3}[區鄉鎮][^\s，,;；。]*/); t.addr = d2 ? d2[0] : ''; }
    t.flight = ''; var fre = /(?:^|[^A-Za-z0-9])([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{2,4})(?![\d:：])/g, fm;
    while ((fm = fre.exec(flat))) { if (/^(AM|PM)$/i.test(fm[1])) continue; t.flight = fm[1] + fm[2]; break; }
    var ad1 = flat.match(/(\d+|[一二兩两三四五六七八九十]+)\s*(?:位)?\s*大人/), kd = flat.match(/(\d+|[一二兩两三四五六七八九十]+)\s*(?:位)?\s*(?:小孩|兒童|小朋友|嬰兒|幼兒)/), tot = flat.match(/(\d+|[一二兩两三四五六七八九十]+)\s*(?:位|人)(?!民)/);
    t.adult = ad1 ? num(ad1[1]) : null; t.kid = kd ? num(kd[1]) : null;
    t.people = (t.adult != null || t.kid != null) ? (t.adult || 0) + (t.kid || 0) : (tot ? num(tot[1]) : null);
    t.lug = parseLugText(flat);
    var st = flat.match(/.{0,4}(?:安全座椅|兒童座椅|汽座|增高墊).{0,8}/); t.seatRaw = st ? st[0] : ''; var sd = st && st[0].match(/(?:安全座椅|兒童座椅|汽座|增高墊)\s*[*xX×]?\s*(\d+)/); t.seats = st ? (sd ? parseInt(sd[1], 10) : seatCount(st[0].replace(/\d+/g, ''), true)) : 0; t.seatGuess = false;
    return finishTrip(t);
  }
  function parse(text) {
    var lines = text.split(/\r?\n/), kv = [];
    lines.forEach(function (ln, idx) {
      var i = ln.search(/[：:]/); if (i < 0) return;
      if (/\d\s*$/.test(ln.slice(0, i)) && /^\s*\d{2}/.test(ln.slice(i + 1))) return;   // 16:20 這種時間的冒號不算欄位
      var key = ln.slice(0, i).replace(/^[\s\d①-⑩]+[.、)）]\s*/, '').replace(/\s+/g, '');
      kv.push([key, ln.slice(i + 1).trim(), idx]);
    });
    var isForm = function (g) { return g.filter(function (x) { return /上車|下車|報到地|目的地|搭車|搭乘|乘車|乘坐|乘客|人數|行李|安全座椅|航班/.test(x[0]); }).length >= 3; };
    // 客人常把接機、送機兩張表單一起貼：欄位名稱第二次出現，就當作下一張表單開始
    // 先看有沒有用空行隔開的多張表單；有兩張以上就直接照空行分
    var segMap = {}, segNo = 0, prevBlank = true;
    lines.forEach(function (ln, idx) { if (!ln.trim()) { prevBlank = true; return; } if (prevBlank && idx > 0) segNo++; prevBlank = false; segMap[idx] = segNo; });
    var segGroups = {};
    kv.forEach(function (x) { (segGroups[segMap[x[2]]] = segGroups[segMap[x[2]]] || []).push(x); });
    var segList = Object.keys(segGroups).map(function (k) { return segGroups[k]; });
    var groups = [], cur = [], seen = {};
    if (segList.filter(isForm).length >= 2) groups = segList; else {
    kv.forEach(function (x) {
      var base = x[0].replace(/[（(].*$/, '');
      if (seen[base] && /日期|姓名|上車|下車|報到地|目的地|航班|電話/.test(base)) { groups.push(cur); cur = []; seen = {}; }
      seen[base] = 1; cur.push(x);
    });
    groups.push(cur); }
    var forms = [], prevEnd = -1;
    groups.forEach(function (g) {
      if (!g.length) return;
      var first = g[0][2], last = g[g.length - 1][2], isKv = {};
      g.forEach(function (x) { isKv[x[2]] = 1; });
      var region = [];
      // 這張表單的範圍：上一張結束到這一張結束，扣掉欄位行；剩下的行（送機、日期、時間、航班…）當補充資料
      for (var i = prevEnd + 1; i <= last; i++) if (!isKv[i] && lines[i].trim() && !(kv.some(function (k) { return k[2] === i; }))) region.push(lines[i].trim());
      prevEnd = last;
      if (!isForm(g)) return;
      var dm = region.join(' ').match(/(送機|接機)/);
      forms.push(parseForm(g, { lines: region, text: region.join('\n'), dir: dm ? (dm[1] === '送機' ? 'drop' : 'pick') : '' }));
    });
    var out = { mode: '', trips: [], found: 0 };
    if (forms.length) { out.mode = 'form'; out.trips = forms; out.found = kv.length; return out; }
    var blocks = text.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (blocks.length < 2) { var parts = text.split(/\r?\n(?=\s*(?:送機|接機))/).map(function (x) { return x.trim(); }).filter(Boolean); if (parts.length > 1) blocks = parts; }
    blocks = blocks.filter(function (b) { return /送機|接機|[市縣區]/.test(b); });
    out.mode = 'free'; out.trips = blocks.map(parseFree); out.found = out.trips.length;
    return out;
  }
  function inZone(addr) {
    addr = String(addr || '');
    var hit = NT.some(function (k) { return addr.indexOf(k) >= 0; });
    if (hit) return { ok: true, how: '地址含「台北／新北」' };
    if (OTHER.test(addr)) return { ok: false };
    if (new RegExp('(' + BARE + ')').test(addr)) return { ok: true, how: '依區名判斷' };
    // 容易和路名搞混的區名（中山、信義…）：出現在地址前 6 個字，而且後面不是「路／街／段…」，才當作區名；「中山路」「中山南路」是路，不算
    var head = addr.replace(/^[台臺新]?北?市|^.{2}[市縣]/, '').slice(0, 6), am = head.match(/(中正|大同|中山|信義|文山|金山|石門)(?![東西南北]?(?:路|街|大道|段|巷|橋|村|里))/);
    if (am) return { ok: true, how: '依區名判斷' };
    return { ok: false };
  }
  function isNight(t) { return t != null && (t >= NIGHT_FROM || t <= NIGHT_TO); }
  function dirOf(i, t) { return (S.dirs && S.dirs[i]) || t.dir; }
  // 實際計價的行程：單一行程勾「來回」時，補一趟反方向的回程
  function tripsOf() {
    var P = S.p, ts = P.trips.map(function (t, i) { return Object.assign({}, t, { dir: dirOf(i, t) }); });
    var both = ts.length > 1 && ts.some(function (t) { return t.dir === 'pick'; }) && ts.some(function (t) { return t.dir === 'drop'; });
    S._auto = both; var round = S.round == null ? both : S.round;
    if (round && ts.length === 1 && ts[0].dir) ts.push(Object.assign({}, ts[0], { dir: ts[0].dir === 'pick' ? 'drop' : 'pick', time: null, date: '', back: true }));
    return { trips: ts, round: round };
  }
  function quote(car, T) {
    var groups = [], nT = T.trips.length;
    T.trips.forEach(function (t) {
      var rows = [], lab = t.dir === 'pick' ? '接機' : '送機';
      rows.push([lab, t.dir === 'pick' ? car.pick : car.drop]);
      if (t.back ? S.nightBack : isNight(t.time)) rows.push(['夜間加成' + (t.time != null ? '（' + hhmm(t.time) + '）' : ''), FEE.night]);
      var seats = S.seats != null ? S.seats : (t.seats || 0);
      if (seats > 0) rows.push(['兒童安全座椅／增高墊 ×' + seats, seats * FEE.seat]);
      if (S.sign) rows.push(['舉牌服務', FEE.sign]);
      if (S.km > 0) rows.push(['行程加點 ' + S.km + ' 公里' + (S.km < FEE.kmMin ? '（以' + FEE.kmMin + '公里計）' : ''), Math.max(S.km, FEE.kmMin) * FEE.kmRate]);
      groups.push({ title: nT > 1 ? [t.date, t.time != null ? hhmm(t.time) : '', lab].filter(Boolean).join(' ') : '', dir: lab, when: [t.date, t.time != null ? hhmm(t.time) : ''].filter(Boolean).join(' '), rows: rows });
    });
    if (T.round && nT > 1) groups.push({ title: '', rows: [['來回同時預約優惠', -FEE.round]] });
    var total = groups.reduce(function (n, g) { return n + g.rows.reduce(function (m, r) { return m + r[1]; }, 0); }, 0);
    return { groups: groups, total: total };
  }
  function advice(trips) {
    var msgs = [], rec = 'sedan', multi = trips.length > 1;
    trips.forEach(function (t) {
      if (t.back) return;
      var pre = multi ? '【' + (t.dir === 'pick' ? '接機' : '送機') + '】' : '', ppl = t.people || 0;
      if (ppl > SEDAN_PEOPLE) { msgs.push(pre + ppl + ' 位乘客（五人座要扣掉司機，最多坐 4 人），請報商務車'); rec = 'van'; }
      if (t.lugPts > SEDAN_CAP) {
        var big = (t.lug.large || 0) + (t.lug.fat || 0);
        msgs.push(pre + (ppl ? ppl + ' 位乘客' : '') + '帶 ' + t.lugN + ' 件行李' + (big ? '（含 ' + big + ' 件大行李箱）' : '') + '，五人座可能放不下，建議報商務車'); rec = 'van';
      }
      if (t.lugPts > VAN_CAP) msgs.push(pre + '行李量很大，連商務車也可能放不下，請再跟客人確認');
    });
    return { msgs: msgs, rec: rec };
  }
  var DEF_TPL = '您好～以下為{標題}報價，提供您參考😊\n\n【{車款}】\n{明細}\n\n合計：{合計}\n\n如需預訂，歡迎與我們聯繫！感謝您的詢問，期待為您服務！';
  function copyMsg(car, T, q) {
    var one = T.trips.length === 1, t0 = T.trips[0];
    var head = one ? [t0.date, t0.time != null ? hhmm(t0.time) : '', t0.dir === 'pick' ? '接機' : '送機'].filter(Boolean).join(' ') : '來回接送機';
    // 明細：先「接機明細」再「送機明細」，每段標上日期時間；來回優惠放最後
    var gs = q.groups.filter(function (g) { return g.dir; }).sort(function (x, y) { return (x.dir === '接機' ? 0 : 1) - (y.dir === '接機' ? 0 : 1); }), tail = q.groups.filter(function (g) { return !g.dir; });
    var line = function (r) { return '・' + r[0] + '：' + (r[1] < 0 ? '−' : '') + fmt(Math.abs(r[1])); };
    var body = gs.map(function (g) { return '▍' + g.dir + '明細' + (g.when ? '（' + g.when + '）' : '') + '\n' + g.rows.map(line).join('\n'); }).concat(tail.map(function (g) { return g.rows.map(line).join('\n'); })).join('\n\n');
    var nm = (T.trips.filter(function (t) { return t.name; })[0] || {}).name || '';
    // 各趟金額（含夜間、座椅等加成）：{送機金額} {接機金額} {優惠} {算式} {金額明細}
    var sub = { '送機': null, '接機': null }, disc = 0;
    q.groups.forEach(function (g) { var n = g.rows.reduce(function (m, r) { return m + r[1]; }, 0); if (g.dir) sub[g.dir] = (sub[g.dir] || 0) + n; else disc += -n; });
    var D = function (n) { return '$' + n; }, parts = [], lines = [];
    ['送機', '接機'].forEach(function (d) { if (sub[d] != null) { parts.push(sub[d]); lines.push(d + '金額' + D(sub[d])); } });
    if (disc) lines.push('來回優惠' + D(disc));
    var formula = parts.length > 1 ? parts.join('+') + (disc ? '-' + disc : '') + '=' + D(q.total) + '！' : '';
    var vars = { '標題': head, '車款': car.name, '明細': body, '合計': fmt(q.total), '客人姓名': nm,
      '送機金額': sub['送機'] != null ? D(sub['送機']) : '', '接機金額': sub['接機'] != null ? D(sub['接機']) : '', '優惠': disc ? D(disc) : '', '算式': formula,
      '金額明細': lines.concat(formula ? [formula] : []).join('\n') };
    var out = (C.tpl || DEF_TPL).split('\n').filter(function (ln) { var m = ln.match(/\{(送機金額|接機金額|優惠|算式)\}/); return !(m && !vars[m[1]]); }).join('\n');
    return out.replace(/\{([^{}]+)\}/g, function (m, k) { return vars.hasOwnProperty(k) ? vars[k] : m; });
  }
  function tripRec(t) {
    var lug = Object.keys(t.lug || {}).map(function (k) { return LUG_NAME[k] + '×' + t.lug[k]; }).join('、');
    var addr = (t.other || '').trim(), air = '桃園機場';
    return { date: t.date || '', time: t.time != null ? hhmm(t.time) : '', dir: t.dir === 'pick' ? '接機' : '送機', addr: addr, from: (t.from || '').trim() || (t.dir === 'pick' ? air : addr), to: (t.to || '').trim() || (t.dir === 'pick' ? addr : air), people: t.people || 0, adult: t.adult, kid: t.kid, flight: t.flight || '', lug: lug, note: t.note || '' };
  }
  var DEF_DTPL = '姓名：{姓名}\n聯絡電話：{電話}\n搭車日期：{日期}\n搭車時間（24小時制）：{時間}\n上車地址：{上車}\n下車地點：{下車}\n航班編號：{航班}\n乘車人數：{人數}\n行李數量：{行李}\n備註需求：{備註}\n\n服務駕駛資料\n駕駛資料\n姓名：{司機姓名}\n電話：{司機電話}\n車型：{車型}\n車色：{車色}\n車牌：{車牌}\n\n*抵達時請聯繫客人用車\n*不須代收\n*要簽派車單、註明開始.結束時間';
  function dispatchText(cust, bk, t) {
    var dv = t.drv || bk.drv || {}, ppl = t.people ? t.people + (t.adult != null || t.kid != null ? '（大人' + (t.adult || 0) + '、小孩' + (t.kid || 0) + '）' : '') : '';
    var vars = { '姓名': cust.name || '', '電話': cust.phone || '', '日期': t.date, '時間': t.time, '上車': t.from, '下車': t.to, '航班': t.flight, '人數': ppl, '行李': t.lug, '備註': t.note, '司機姓名': dv.name || '', '司機電話': dv.phone || '', '車型': dv.model || '', '車色': dv.color || '', '車牌': dv.plate || '' };
    return (C.dtpl || DEF_DTPL).replace(/\{([^{}]+)\}/g, function (m, k) { return vars.hasOwnProperty(k) ? vars[k] : m; });
  }
  function assignDlg(cust, bk, title) {
    var cur = C.list.filter(function (c) { return c.id === cust.id; })[0] || cust;
    bk = (cur.bookings || []).filter(function (x) { return String(x.ts) === String(bk.ts); })[0] || bk;
    var trips = bk.trips || [], dlg = document.createElement('dialog'); dlg.className = 'r-dlg';
    var opts = function (sel) { var ds = C.drivers.slice(); if (sel && !ds.some(function (d) { return d.name === sel; })) ds.push({ name: sel }); return '<option value="">尚未指派</option>' + ds.map(function (d) { return '<option' + (d.name === sel ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join(''); };
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">🚖 指派司機（' + esc(cust.name || cust.phone || '') + '）</div>' + (C.drivers.length ? '' : '<div class="r-warn" style="padding:8px 10px;font-size:13px">還沒有常用司機，請先到「🚖 常用司機」新增。</div>') +
      trips.map(function (t, i) { var sel = (t.drv || bk.drv || {}).name || ''; return '<label>' + esc([t.dir, t.date, t.time].filter(Boolean).join(' ')) + '</label><select class="drvsel" data-i="' + i + '">' + opts(sel) + '</select>'; }).join('') +
      '<div class="err"></div><div class="r-da"><button type="button" class="cancel">取消</button><button class="ok">儲存</button></div></form>';
    root.appendChild(dlg);
    var err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok');
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('form').onsubmit = function (e) {
      e.preventDefault(); ok.disabled = true; err.textContent = '儲存中…';
      var ds = [].map.call(dlg.querySelectorAll('.drvsel'), function (sel, i) { var n = sel.value, old = trips[i].drv || bk.drv; return n ? (C.drivers.filter(function (x) { return x.name === n; })[0] || (old && old.name === n ? old : { name: n })) : null; });
      api({ action: 'setBookingDrivers', id: cust.id, ts: bk.ts, drivers: ds }).then(function (d) {
        if (d && d.ok) { var i = C.list.map(function (c) { return c.id; }).indexOf(d.cust.id); if (i >= 0) C.list[i] = d.cust; dlg.close(); render(); var nb = (d.cust.bookings || []).filter(function (x) { return String(x.ts) === String(bk.ts); })[0] || bk; dispatchDlg(d.cust, nb, title || '📋 派車資料'); }
        else { err.textContent = (d && d.msg) || '儲存失敗（Apps Script 還沒更新，請貼上新版並重新部署）'; ok.disabled = false; }
      }, function (er) { err.textContent = (er && er.message === 'nopin') ? C.err : '連線失敗'; ok.disabled = false; });
    };
    dlg.showModal();
  }
  function dispatchDlg(cust, bk, title) {
    var trips = bk.trips || [], dlg = document.createElement('dialog'); dlg.className = 'r-dlg wide';
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">' + esc(title || '📋 派車資料') + '</div>' + ((bk.trips || []).every(function (t) { return t.drv || bk.drv; }) ? '' : '<div class="r-warn" style="padding:8px 10px;font-size:13px">有行程還沒指派司機，司機欄位會是空白。</div>') +
      trips.map(function (t, i) { return '<div class="r-dm"><div class="r-dmh">' + esc([t.date, t.time, t.dir].filter(Boolean).join(' ')) + '</div><pre class="r-dmt">' + esc(dispatchText(cust, bk, t)) + '</pre><button type="button" class="r-copy" data-i="' + i + '">📋 複製這一趟</button></div>'; }).join('') +
      '<div class="r-da">' + (cust && cust.id ? '<button type="button" class="asg">🚖 指派司機</button>' : '') + '<button type="button" class="edit">✏️ 編輯範本</button><button type="button" class="cancel">關閉</button></div></form>';
    root.appendChild(dlg);
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('.edit').onclick = function () { dlg.close(); tplDlg('dispatch'); };
    var ab = dlg.querySelector('.asg'); if (ab) ab.onclick = function () { dlg.close(); assignDlg(cust, bk, title); };
    [].forEach.call(dlg.querySelectorAll('.r-copy'), function (bt) { bt.onclick = function () { copyText(dispatchText(cust, bk, trips[+bt.dataset.i]), bt); }; });
    dlg.showModal();
  }
  function tplDlg(kind) {
    var dsp = kind === 'dispatch', DEF = dsp ? DEF_DTPL : DEF_TPL, cur = (dsp ? C.dtpl : C.tpl) || DEF;
    var hint = dsp ? '可用的變數（會自動換成內容）：<br><b>{姓名} {電話} {日期} {時間} {上車} {下車} {航班} {人數} {行李} {備註} {司機姓名} {司機電話} {車型} {車色} {車牌}</b>'
      : '可用的變數（會自動換成內容）：<br><b>{標題}</b> 例：2027/01/09 04:15 送機　<b>{車款}</b>　<b>{明細}</b> 各項費用　<b>{合計}</b>　<b>{客人姓名}</b><br>各趟金額：<b>{金額明細}</b>（整段：送機金額／接機金額／來回優惠／算式）或單獨用 <b>{送機金額} {接機金額} {優惠} {算式}</b>';
    var dlg = document.createElement('dialog'); dlg.className = 'r-dlg' + (dsp ? ' wide' : '');
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">' + (dsp ? '✏️ 派車資料範本' : '✏️ 報價訊息範本') + '</div><div class="r-info">' + hint + '</div><textarea rows="12" style="margin-top:8px">' + esc(cur) + '</textarea><div class="err"></div><div class="r-da"><button type="button" class="reset">還原預設</button><button type="button" class="cancel">取消</button><button class="ok">儲存</button></div></form>';
    root.appendChild(dlg);
    var ta = dlg.querySelector('textarea'), err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok');
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('.reset').onclick = function () { ta.value = DEF; };
    dlg.querySelector('form').onsubmit = function (e) {
      e.preventDefault(); ok.disabled = true; err.textContent = '儲存中…';
      var v = ta.value.trim() === DEF ? '' : ta.value;
      api({ action: dsp ? 'saveDtpl' : 'saveTpl', tpl: v }).then(function (d) { if (d && d.ok) { if (dsp) C.dtpl = v; else C.tpl = v; dlg.close(); } else { err.textContent = '儲存失敗（Apps Script 可能還沒更新）'; ok.disabled = false; } },
        function (er) { err.textContent = (er && er.message === 'nopin') ? C.err : '連線失敗'; ok.disabled = false; });
    };
    dlg.showModal();
  }

  /* ====== 客人資料（存在 Apps Script，同事共用）====== */
  function normPhone(p) { var d = String(p || '').replace(/\D/g, ''); if (d.indexOf('886') === 0) d = '0' + d.slice(3); return d; }
  function findCust(name, phone) {
    var np = normPhone(phone), nm = String(name || '').trim().toLowerCase(), r = null;
    if (np.length >= 8) r = C.list.filter(function (c) { return normPhone(c.phone) === np; })[0];
    if (!r && nm) r = C.list.filter(function (c) { return String(c.name || '').trim().toLowerCase() === nm; })[0];
    return r || null;
  }
  function api(body) {
    var isGet = !body;
    var url = GAS + '?action=getCust&pin=' + encodeURIComponent(PIN) + '&_=' + Date.now();
    return fetch(isGet ? url : GAS, isGet ? {} : { method: 'POST', body: JSON.stringify(Object.assign({ pin: PIN }, body)) }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.error === 'NOPIN') { C.err = '尚未在 Apps Script 設定 CUST_PIN（客人資料密碼），為了保護個資，設定前無法使用'; throw new Error('nopin'); }
      if (d && d.error === 'AUTH') {
        return new Promise(function (res, rej) {
          askSecret('🔒 請輸入客人資料密碼', function (v, done) { PIN = v; try { localStorage.setItem('cbi_ride_pin', PIN); } catch (e) {} api(body).then(function (x) { done(''); res(x); }, function (er) { done('連線失敗'); rej(er); }); }, function () { rej(new Error('cancel')); });
        });
      }
      return d;
    });
  }
  function loadCust() {
    return api().then(function (d) { if (d && Array.isArray(d.list)) { C.list = d.list; C.tpl = d.tpl || ''; C.prices = d.prices || {}; C.drivers = d.drivers || []; C.dtpl = d.dtpl || ''; C.ok = true; C.err = ''; } else C.err = 'Apps Script 還沒更新（沒有客人資料功能）'; render(); },
      function (er) { if (!(er && er.message === 'nopin')) C.err = (er && er.message === 'cancel') ? '需要輸入客人資料密碼才能使用' : '客人資料載入失敗'; render(); });
  }
  function askSecret(title, submit, onCancel) {
    var dlg = document.createElement('dialog'); dlg.className = 'r-dlg';
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">' + esc(title) + '</div><div style="position:relative"><input type="password" required style="width:100%;padding-right:44px"><button type="button" class="eye" aria-label="顯示或隱藏">👁️</button></div><div class="err"></div><div class="r-da"><button type="button" class="cancel">取消</button><button class="ok">確定</button></div></form>';
    root.appendChild(dlg);
    var inp = dlg.querySelector('input'), err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok'), fin = false;
    dlg.addEventListener('close', function () { dlg.remove(); if (!fin && onCancel) onCancel(); });
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('.eye').onclick = function (e) { var sh = inp.type === 'password'; inp.type = sh ? 'text' : 'password'; e.currentTarget.textContent = sh ? '🙈' : '👁️'; };
    dlg.querySelector('form').onsubmit = function (e) { e.preventDefault(); ok.disabled = true; err.textContent = '驗證中…'; submit(inp.value.trim(), function (m) { if (m) { err.textContent = m; ok.disabled = false; } else { fin = true; dlg.close(); } }); };
    dlg.showModal(); inp.focus();
  }
  // 價格組：接機／送機基本價依客人類別不同（額外費用共用）；沒設定的價格組暫用「一般」
  function groupHasPrice(g) { return !!(C.prices[g] && (C.prices[g].sedan || C.prices[g].van)); }
  function activeGroup() {
    if (S.group) return S.group;
    var P = S.p, nm = '', ph = '';
    if (P) P.trips.forEach(function (t) { if (!nm && t.name) nm = t.name; if (!ph && t.phone) ph = t.phone; });
    var mc = findCust(nm, ph); return mc && types().indexOf(mc.type) >= 0 ? mc.type : '一般';
  }
  function carsX() {
    var g = activeGroup(), ov = C.prices[g] || {};
    return CARS.filter(function (c) { return !(ov[c.id] && ov[c.id].off); }).map(function (c) { var o = ov[c.id]; return o ? Object.assign({}, c, { pick: o.pick, drop: o.drop }) : c; });
  }
  function priceDlg() {
    var dlg = document.createElement('dialog'); dlg.className = 'r-dlg wide';
    function card(g, ov) {
      var set = !!(ov && (ov.sedan || ov.van));
      var body = CARS.map(function (c) {
        var o = (ov && ov[c.id]) || c;
        return '<div class="r-pr' + (o.off ? ' off' : '') + '"><span>' + esc(c.short) + '</span><label class="r-offl"><input type="checkbox" data-id="' + c.id + '" data-k="off"' + (o.off ? ' checked' : '') + '>不提供</label><label>接機<input type="number" min="0" data-id="' + c.id + '" data-k="pick" value="' + o.pick + '"></label><label>送機<input type="number" min="0" data-id="' + c.id + '" data-k="drop" value="' + o.drop + '"></label></div>';
      }).join('');
      var sum = set ? CARS.map(function (c) { var o = ov[c.id] || c; return c.short + (o.off ? ' 不提供' : ' ' + o.pick + '/' + o.drop); }).join('　') : '尚未設定（暫用一般價）';
      return '<details class="r-pg" data-g="' + esc(g) + '"' + (g === '一般' ? '' : '') + '><summary><b>' + esc(g) + '</b><span class="r-ps">' + esc(g === '一般' && !set ? '預設價格' : sum) + '</span></summary>' + body +
        (g === '一般' ? '' : '<button type="button" class="r-delg">🗑 刪除這個價格組</button>') + '</details>';
    }
    var gl = types();
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">⚙️ 價格設定（基本接機／送機價）</div><div class="r-info">每個價格組就是一種客人類別，點開可以改價格。夜間、座椅等額外費用各組都一樣。</div><div class="r-pgs">' + gl.map(function (g) { return card(g, C.prices[g]); }).join('') + '</div><button type="button" class="add r-addd r-addg">＋ 新增價格組</button><div class="err"></div><div class="r-da"><button type="button" class="cancel">取消</button><button class="ok">儲存</button></div></form>';
    root.appendChild(dlg);
    var box = dlg.querySelector('.r-pgs'), err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok');
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.addEventListener('click', function (e) { if (e.target.classList.contains('r-delg')) { var d = e.target.closest('.r-pg'); if (confirm('刪除價格組「' + d.dataset.g + '」？（已經存在這個類別的客人不會被刪除）')) d.remove(); } });
    dlg.querySelector('.r-addg').onclick = function () {
      var n = (prompt('新價格組名稱（例如：某某公司）') || '').trim(); if (!n) return;
      if ([].some.call(box.querySelectorAll('.r-pg'), function (x) { return x.dataset.g === n; })) { alert('已經有這個價格組了'); return; }
      box.insertAdjacentHTML('beforeend', card(n, null)); var nd = box.lastElementChild; nd.open = true; nd.scrollIntoView({ block: 'nearest' });
    };
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var out = {};
      [].forEach.call(box.querySelectorAll('.r-pg'), function (pg) {
        var g = pg.dataset.g, vals = {}, changed = false, prev = C.prices[g] || {};
        [].forEach.call(pg.querySelectorAll('input'), function (i) {
          var id = i.dataset.id; vals[id] = vals[id] || {};
          if (i.dataset.k === 'off') { if (i.checked) { vals[id].off = true; changed = true; } return; }
          var v = parseFloat(i.value) || 0; vals[id][i.dataset.k] = v;
          var dv = CARS.filter(function (c) { return c.id === id; })[0][i.dataset.k]; if (v !== dv) changed = true;
        });
        out[g] = (changed || prev.sedan || prev.van) ? vals : {};
      });
      ok.disabled = true; err.textContent = '儲存中…';
      api({ action: 'savePrices', prices: out }).then(function (d) { if (d && d.ok) { C.prices = out; dlg.close(); render(); } else { err.textContent = '儲存失敗（Apps Script 可能還沒更新）'; ok.disabled = false; } },
        function (er) { err.textContent = (er && er.message === 'nopin') ? C.err : '連線失敗'; ok.disabled = false; });
    };
    dlg.showModal();
  }
  function driversDlg() {
    var dlg = document.createElement('dialog'); dlg.className = 'r-dlg';
    function sum(d) { return [d.model, d.color, d.plate].filter(Boolean).join('　') || '尚未填車輛資料'; }
    function row(d, open) { return '<details class="r-pg r-dr2"' + (open ? ' open' : '') + '><summary><b class="dn">' + esc(d.name || '（新司機）') + '</b><span class="r-ps">' + esc(sum(d)) + '</span></summary><div class="r-dr"><input data-k="name" placeholder="姓名" value="' + esc(d.name) + '"><input data-k="phone" placeholder="電話" inputmode="tel" value="' + esc(d.phone) + '"><input data-k="model" placeholder="車型（例：Granvia 7座含司機）" value="' + esc(d.model || '') + '"><input data-k="color" placeholder="車色" value="' + esc(d.color || '') + '"><input data-k="plate" placeholder="車牌" value="' + esc(d.plate || '') + '"></div><button type="button" class="r-delg x">🗑 刪除這位司機</button></details>'; }
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">🚖 常用司機</div><div class="r-info">設定好之後，「確定預約」時可以直接選司機，並自動帶入派車資料。點卡片展開編輯。</div><div class="r-drs">' + C.drivers.map(function (d) { return row(d, false); }).join('') + '</div><button type="button" class="add r-addd">＋ 新增司機</button><div class="err"></div><div class="r-da"><button type="button" class="cancel">取消</button><button class="ok">儲存</button></div></form>';
    root.appendChild(dlg);
    var box = dlg.querySelector('.r-drs'), err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok');
    function val(c, k) { return c.querySelector('[data-k=' + k + ']').value.trim(); }
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.addEventListener('click', function (e) { if (e.target.classList.contains('x')) { var c = e.target.closest('details'); if (c) c.remove(); } });
    dlg.addEventListener('input', function (e) { var c = e.target.closest && e.target.closest('details.r-dr2'); if (!c) return; var d = { name: val(c, 'name'), model: val(c, 'model'), color: val(c, 'color'), plate: val(c, 'plate') }; c.querySelector('.dn').textContent = d.name || '（新司機）'; c.querySelector('.r-ps').textContent = sum(d); });
    dlg.querySelector('.r-addd').onclick = function () { box.insertAdjacentHTML('beforeend', row({ name: '', phone: '', model: '', color: '', plate: '' }, true)); var l = box.lastElementChild; l.scrollIntoView({ block: 'nearest' }); l.querySelector('[data-k=name]').focus(); };
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    dlg.querySelector('form').onsubmit = function (e) {
      e.preventDefault();
      var ds = [].map.call(box.querySelectorAll('details.r-dr2'), function (r) { return { name: val(r, 'name'), phone: val(r, 'phone'), model: val(r, 'model'), color: val(r, 'color'), plate: val(r, 'plate') }; }).filter(function (d) { return d.name; });
      ok.disabled = true; err.textContent = '儲存中…';
      api({ action: 'saveDrivers', drivers: ds }).then(function (d) { if (d && d.ok) { C.drivers = ds; dlg.close(); } else { err.textContent = '儲存失敗（Apps Script 可能還沒更新）'; ok.disabled = false; } },
        function (er) { err.textContent = (er && er.message === 'nopin') ? C.err : '連線失敗'; ok.disabled = false; });
    };
    dlg.showModal();
  }
  function typeOpts(sel) { var tl = types(); if (sel && tl.indexOf(sel) < 0) tl = tl.concat(sel); return tl.map(function (t) { return '<option' + (t === sel ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join(''); }
  function confirmDlg(car) {
    var T = tripsOf(), q = quote(car, T), P = S.p, t0 = P.trips[0] || {};
    var name = (P.trips.filter(function (t) { return t.name; })[0] || {}).name || '', phone = (P.trips.filter(function (t) { return t.phone; })[0] || {}).phone || '';
    var ex = findCust(name, phone); if (ex) { name = ex.name || name; phone = ex.phone || phone; }
    var dlg = document.createElement('dialog'); dlg.className = 'r-dlg';
    dlg.innerHTML = '<form method="dialog"><div class="r-dt">✅ 確定預約（' + esc(car.short) + '　' + fmt(q.total) + '）</div>' +
      (ex ? '<div class="r-info">老客人，會把這次預約加到他的紀錄（目前 ' + (ex.bookings || []).length + ' 次）</div>' : '<div class="r-info">新客人，會建立客人資料</div>') +
      '<label>姓名</label><input name="name" value="' + esc(name) + '"><label>電話</label><input name="phone" value="' + esc(phone) + '" inputmode="tel">' +
      '<label>類別</label><select name="type">' + typeOpts(ex ? ex.type : '一般') + '</select>' + T.trips.map(function (t, i) { return '<label>' + esc([t.dir === 'pick' ? '接機' : '送機', t.date, t.time != null ? hhmm(t.time) : ''].filter(Boolean).join(' ')) + '　指派司機（選填）</label><select class="drvsel" data-i="' + i + '"><option value="">尚未指派</option>' + C.drivers.map(function (d) { return '<option>' + esc(d.name) + '</option>'; }).join('') + '</select>'; }).join('') + '<label>備註（選填）</label><textarea name="note" rows="2">' + esc(ex && ex.note ? ex.note : '') + '</textarea>' +
      '<div class="err"></div><div class="r-da"><button type="button" class="cancel">取消</button><button class="ok">確定預約</button></div></form>';
    root.appendChild(dlg);
    var f = dlg.querySelector('form'), err = dlg.querySelector('.err'), ok = dlg.querySelector('.ok');
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.querySelector('.cancel').onclick = function () { dlg.close(); };
    f.onsubmit = function (e) {
      e.preventDefault();
      if (!f.name.value.trim() && !f.phone.value.trim()) { err.textContent = '姓名或電話至少填一個'; return; }
      ok.disabled = true; err.textContent = '儲存中…';
      var trs = T.trips.map(tripRec), names = [];
      [].forEach.call(dlg.querySelectorAll('.drvsel'), function (sel) { var dv = C.drivers.filter(function (x) { return x.name === sel.value; })[0] || null; trs[+sel.dataset.i].drv = dv; if (dv && names.indexOf(dv.name) < 0) names.push(dv.name); });
      var booking = { ts: Date.now(), driver: names.join('、'), group: activeGroup(), car: car.name, total: q.total, round: T.round && T.trips.length > 1, trips: trs };
      api({ action: 'confirmBooking', name: f.name.value, phone: f.phone.value, type: f.type.value, note: f.note.value, booking: booking }).then(function (d) {
        if (d && d.ok) { var i = C.list.map(function (c) { return c.id; }).indexOf(d.cust.id); if (i >= 0) C.list[i] = d.cust; else C.list.push(d.cust); dlg.close(); render(); dispatchDlg(d.cust, booking, '✅ 已確定預約（' + (d.cust.name || d.cust.phone) + '・' + d.cust.type + '・第 ' + d.cust.bookings.length + ' 次）'); }
        else { err.textContent = (d && d.msg) || '儲存失敗（Apps Script 可能還沒更新）'; ok.disabled = false; }
      }, function (er) { if (er && er.message === 'cancel') { dlg.close(); return; } err.textContent = (er && er.message === 'nopin') ? C.err : '連線失敗'; ok.disabled = false; });
    };
    dlg.showModal();
  }
  function renderCust() {
    var h = headHTML();
    if (C.err) h += '<div class="r-warn">' + esc(C.err) + '</div>';
    var counts = { '全部': C.list.length }; types().forEach(function (t) { counts[t] = C.list.filter(function (c) { return c.type === t; }).length; });
    h += '<input class="r-search" type="search" placeholder="搜尋姓名或電話…" value="' + esc(C.q) + '" data-a="cq">';
    h += '<div class="r-chips">' + ['全部'].concat(types()).map(function (t) { return '<button data-a="ctype" data-v="' + esc(t) + '" class="' + (C.type === t ? 'on' : '') + '">' + esc(t) + ' <i>' + counts[t] + '</i></button>'; }).join('') + '</div>';
    var q = C.q.trim().toLowerCase(), qn = normPhone(C.q);
    var list = C.list.filter(function (c) { return (C.type === '全部' || c.type === C.type) && (!q || String(c.name || '').toLowerCase().indexOf(q) >= 0 || (qn && normPhone(c.phone).indexOf(qn) >= 0)); })
      .sort(function (a, b) { var la = (a.bookings || []).slice(-1)[0], lb = (b.bookings || []).slice(-1)[0]; return ((lb && lb.ts) || b.created || 0) - ((la && la.ts) || a.created || 0); });
    h += list.map(function (c) {
      var bk = c.bookings || [], open = C.open === c.id;
      var d = '<details class="r-cust"' + (open ? ' open' : '') + ' data-id="' + esc(c.id) + '"><summary><span class="r-cn">' + esc(c.name || '（未填姓名）') + '</span><span class="r-tb t' + Math.min(2, Math.max(0, types().indexOf(c.type))) + '">' + esc(c.type || '一般') + '</span><span class="r-cp">' + esc(c.phone || '') + '</span><span class="r-cc">' + bk.length + ' 次</span></summary>';
      if (open) {
        d += '<div class="r-ed"><label>姓名</label><input data-k="name" value="' + esc(c.name) + '"><label>電話</label><input data-k="phone" value="' + esc(c.phone) + '"><label>類別</label><select data-k="type">' + typeOpts(c.type) + '</select><label>備註</label><textarea data-k="note" rows="2">' + esc(c.note) + '</textarea>' +
          '<div class="r-row"><button data-a="csave" data-id="' + esc(c.id) + '" class="pri">💾 儲存</button><button data-a="cfill" data-id="' + esc(c.id) + '">帶入新單</button><button data-a="cdel" data-id="' + esc(c.id) + '" class="danger">刪除</button></div></div>';
        d += '<div class="r-hist">' + (bk.length ? bk.slice().reverse().map(function (b) {
          return '<div class="r-h"><b>' + new Date(b.ts).toLocaleDateString('zh-TW') + '</b> ' + esc(b.car) + ' ' + fmt(b.total) + (b.driver ? ' 🚖' + esc(b.driver) : '') + ' <button class="r-mini" data-a="asg" data-id="' + esc(c.id) + '" data-ts="' + b.ts + '">🚖 指派司機</button><button class="r-mini" data-a="dmsg" data-id="' + esc(c.id) + '" data-ts="' + b.ts + '">📋 派車資料</button><div class="r-hs">' + (b.trips || []).map(function (t) { return esc([t.date, t.time, t.dir, t.addr].filter(Boolean).join(' ')); }).join('<br>') + '</div></div>';
        }).join('') : '<div class="r-empty">還沒有預約紀錄</div>') + '</div>';
      }
      return d + '</details>';
    }).join('');
    if (!list.length) h += '<div class="r-empty">' + (C.ok ? '沒有符合的客人。按報價卡上的「確定預約」就會建立客人資料。' : '載入中…') + '</div>';
    root.innerHTML = h;
  }
  function headHTML() {
    return '<div class="r-head"><h2>🚐 雙北機場接送報價</h2><div class="r-seg"><button data-a="view" data-v="quote" class="' + (S.view === 'quote' ? 'on' : '') + '">報價</button><button data-a="view" data-v="cust" class="' + (S.view === 'cust' ? 'on' : '') + '">👥 客人 ' + (C.ok ? C.list.length : '') + '</button></div></div>';
  }

  function render() {
    if (S.view === 'cust') return renderCust();
    var P = S.p, h = '';
    h += headHTML();
    h += '<textarea id="rText" rows="6" placeholder="把客人填好的訊息整段貼在這裡…（表單格式、或像「送機 1/9 AM04:15 板橋…」這種自由寫法都可以）">' + esc(S.text) + '</textarea>';
    h += '<div class="r-tools"><button data-a="clear">🗑 清除</button><button data-a="form">📋 複製客人填寫表單</button><button data-a="list">📋 複製完整報價表</button><button data-a="tpl">✏️ 編輯報價訊息範本</button><button data-a="prices">⚙️ 價格設定</button><button data-a="drivers">🚖 常用司機</button></div><!--RES-->';
    if (!S.text.trim()) { out(h + '<div class="r-empty">貼上客人的訊息，就會自動算出轎車／商務車兩種報價。</div>'); return; }
    if (!P.trips.length) { out(h + '<div class="r-warn">讀不出行程資料。表單請保留「欄位：內容」；自由格式請至少包含「送機／接機」和地址。</div>'); return; }
    var T = tripsOf(), multi = P.trips.length > 1;
    P.trips.forEach(function (t, i) {
      var d = T.trips[i], zone = inZone(t.other), ok = zone.ok || S.zoneForce;
      h += '<div class="r-sum">';
      h += '<div class="r-seg"><button data-a="dir" data-i="' + i + '" data-v="pick" class="' + (d.dir === 'pick' ? 'on' : '') + '">接機</button><button data-a="dir" data-i="' + i + '" data-v="drop" class="' + (d.dir === 'drop' ? 'on' : '') + '">送機</button></div>';
      if (!d.dir) h += '<div class="r-warn">看不出哪一邊是機場，請先選「接機」或「送機」</div>';
      var chips = [['日期時間', [t.date, t.time != null ? hhmm(t.time) : t.timeRaw].filter(Boolean).join(' ') || null],
        ['地點', t.addr != null ? (t.addr || null) : ((t.from || '?') + ' → ' + (t.to || '?'))],
        ['人數', t.people ? t.people + ' 人' + (t.adult != null || t.kid != null ? '（大' + (t.adult || 0) + ' 小' + (t.kid || 0) + '）' : '') : null],
        ['行李', t.lugN ? Object.keys(t.lug).map(function (k) { return LUG_NAME[k] + '×' + t.lug[k]; }).join('、') : '無']];
      if (t.flight) chips.push(['航班', t.flight]);
      h += '<dl class="r-dl">' + chips.map(function (c) { return '<div><dt>' + c[0] + '</dt><dd' + (c[1] ? '' : ' class="miss"') + '>' + (c[1] ? esc(c[1]) : '未填') + '</dd></div>'; }).join('') + '</dl>';
      if (!ok) h += '<div class="r-warn" style="margin:10px 0 0">這個地址看起來<b>不在雙北</b>（' + esc((t.other || '').trim() || '沒有地址') + '），不適用這份報價。<button data-a="zone">仍用雙北價格</button></div>';
      else if (zone.how === '依區名判斷') h += '<div class="r-info" style="margin:10px 0 0">雙北地址（依區名判斷）</div>';
      h += '</div>';
    });
    var nm0 = (P.trips.filter(function (t) { return t.name; })[0] || {}).name, ph0 = (P.trips.filter(function (t) { return t.phone; })[0] || {}).phone, mc = findCust(nm0, ph0);
    if (mc) h += '<div class="r-info r-known">👤 老客人：<b>' + esc(mc.name || mc.phone) + '</b>（' + esc(mc.type) + '）　' + esc(mc.phone || '') + '　已預約 ' + (mc.bookings || []).length + ' 次' + (mc.note ? '<br>備註：' + esc(mc.note) : '') + '</div>';
    var allOk = P.trips.every(function (t) { return inZone(t.other).ok || S.zoneForce; }), allDir = T.trips.every(function (t) { return t.dir; });
    if (allOk && allDir) {
      var adv = advice(T.trips);
      if (adv.msgs.length) h += '<div class="r-alert">⚠️ ' + adv.msgs.map(esc).join('<br>⚠️ ') + '<div class="r-sub">兩種車款價格都算好了，請選擇要報哪一種。</div></div>';
      var seatsShown = S.seats != null ? S.seats : P.trips[0].seats || 0;
      h += '<div class="r-opts">' +
        '<label class="r-chk"><input type="checkbox" data-a="round"' + (T.round ? ' checked' : '') + '> 來回同時預約（−' + FEE.round + '）</label>' +
        (T.round && P.trips.length === 1 ? '<label class="r-chk"><input type="checkbox" data-a="nightBack"' + (S.nightBack ? ' checked' : '') + '> 回程是夜間</label>' : '') +
        '<label class="r-chk"><input type="checkbox" data-a="sign"' + (S.sign ? ' checked' : '') + '> 舉牌</label>' +
        '<label class="r-num">價格組 <select data-a="group">' + types().map(function (g) { return '<option' + (g === activeGroup() ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select></label>' +
        '<label class="r-num">座椅 <input type="number" min="0" data-a="seats" value="' + seatsShown + '"></label>' +
        '<label class="r-num">加點 <input type="number" min="0" data-a="km" value="' + (S.km || '') + '" placeholder="0"> 公里</label></div>';
      if (activeGroup() !== '一般' && !groupHasPrice(activeGroup())) h += '<div class="r-info">「' + esc(activeGroup()) + '」價格組還沒設定價格，暫用一般價格（按上方「⚙️ 價格設定」可以設定）。</div>';
      var guess = P.trips.filter(function (t) { return t.seatGuess; })[0];
      if (guess) h += '<div class="r-info">座椅欄寫的是「' + esc(guess.seatRaw) + '」，沒看到數量，先當 1 個，請確認。</div>';
      var noTime = P.trips.some(function (t) { return t.time == null; });
      if (noTime) h += '<div class="r-info">有行程沒讀到搭車時間，夜間加成沒有計入，請自行確認。</div>';
      if (multi && T.round) h += '<div class="r-info">偵測到接機＋送機兩趟，已套用來回優惠；夜間加成依各趟時間分別計算。</div>';
      h += '<div class="r-cars">' + carsX().map(function (car) {
        var q = quote(car, T), rec = adv.rec === car.id && adv.msgs.length;
        return '<section class="r-car' + (rec ? ' rec' : '') + '"><div class="r-ct">' + car.icon + ' ' + car.name + (rec ? '<em>建議</em>' : '') + '</div>' +
          q.groups.map(function (g) { return (g.title ? '<div class="r-gt">' + esc(g.title) + '</div>' : '') + '<ul>' + g.rows.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + (r[1] < 0 ? '−' : '') + fmt(Math.abs(r[1])) + '</b></li>'; }).join('') + '</ul>'; }).join('') +
          '<div class="r-tot"><span>合計</span><b>' + fmt(q.total) + '</b></div>' +
          '<button class="r-copy" data-a="copy" data-id="' + car.id + '">📋 複製' + car.short + '報價</button><button class="r-book" data-a="book" data-id="' + car.id + '">✅ 確定預約（' + car.short + '）</button></section>';
      }).join('') + '</div>';
    }
    out(h);
  }
  function out(h) {
    if (S.partial) { var rr = document.getElementById('rRes'); if (rr) { rr.innerHTML = h.slice(h.indexOf('<!--RES-->') + 10); return; } }
    root.innerHTML = h.replace('<!--RES-->', '<div id="rRes">') + '</div>';
  }
  function copyText(t, btn) {
    function ok() { if (!btn) return; var o = btn.textContent; btn.textContent = '✅ 已複製'; btn.classList.add('done'); setTimeout(function () { btn.textContent = o; btn.classList.remove('done'); }, 1400); }
    function fb() { var ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); ok(); } catch (e) { alert('複製失敗，請手動選取'); } ta.remove(); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, fb); else fb();
  }
  root.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-a]'); if (!b) return; var a = b.dataset.a;
    if (a === 'clear') { S.text = ''; S.p = null; render(); }
    else if (a === 'view') { S.view = b.dataset.v; if (S.view === 'cust' && !C.ok) loadCust(); render(); }
    else if (a === 'ctype') { C.type = b.dataset.v; render(); }
    else if (a === 'book') { confirmDlg(carsX().filter(function (c) { return c.id === b.dataset.id; })[0]); }
    else if (a === 'cdel') { var dc = C.list.filter(function (c) { return c.id === b.dataset.id; })[0]; if (dc && confirm('刪除「' + (dc.name || dc.phone) + '」和他的所有預約紀錄？')) api({ action: 'delCust', id: dc.id }).then(function (d) { if (d && d.ok) { C.list = C.list.filter(function (c) { return c.id !== dc.id; }); C.open = ''; render(); } else alert('刪除失敗'); }); }
    else if (a === 'csave') { var cd = b.closest('details'), cc = C.list.filter(function (c) { return c.id === b.dataset.id; })[0], pl = { action: 'saveCust', id: cc.id }; [].forEach.call(cd.querySelectorAll('[data-k]'), function (el) { pl[el.dataset.k] = el.value; }); api(pl).then(function (d) { if (d && d.ok) { Object.assign(cc, d.cust); alert('✅ 已儲存'); render(); } else alert((d && d.msg) || '儲存失敗'); }); }
    else if (a === 'cfill') { var cf = C.list.filter(function (c) { return c.id === b.dataset.id; })[0]; S.text = '姓名：' + (cf.name || '') + '\n電話號碼：' + (cf.phone || '') + '\n'; S.p = parse(S.text); S.view = 'quote'; render(); var tx = document.getElementById('rText'); if (tx) { tx.focus(); tx.setSelectionRange(S.text.length, S.text.length); } }
    else if (a === 'tpl') tplDlg("quote");
    else if (a === 'asg') { var ac = C.list.filter(function (c) { return c.id === b.dataset.id; })[0], ab2 = ac && (ac.bookings || []).filter(function (x) { return String(x.ts) === b.dataset.ts; })[0]; if (ab2) assignDlg(ac, ab2); }
    else if (a === 'dmsg') { var dc2 = C.list.filter(function (c) { return c.id === b.dataset.id; })[0], db = dc2 && (dc2.bookings || []).filter(function (x) { return String(x.ts) === b.dataset.ts; })[0]; if (db) dispatchDlg(dc2, db, '📋 派車資料'); }
    else if (a === 'prices') priceDlg();
    else if (a === 'drivers') driversDlg();
    else if (a === 'form') copyText(FORM, b);
    else if (a === 'list') copyText(PRICELIST, b);
    else if (a === 'dir') { S.dirs[b.dataset.i] = b.dataset.v; render(); }
    else if (a === 'zone') { S.zoneForce = true; render(); }
    else if (a === 'copy') { var car = carsX().filter(function (c) { return c.id === b.dataset.id; })[0]; var T = tripsOf(); copyText(copyMsg(car, T, quote(car, T)), b); }
  });
  root.addEventListener('toggle', function (e) { var d = e.target; if (d.classList && d.classList.contains('r-cust')) { if (d.open && C.open !== d.dataset.id) { C.open = d.dataset.id; render(); } else if (!d.open && C.open === d.dataset.id) C.open = ''; } }, true);
  root.addEventListener('input', function (e) {
    if (e.target.id === 'rText') {
      var old = S.text.length; S.text = e.target.value; S.p = parse(S.text);
      if (Math.abs(S.text.length - old) > 15 || !S.text.trim()) { S.dirs = {}; S.zoneForce = false; S.seats = null; S.round = null; S.nightBack = false; S.sign = false; S.km = 0; }
      S.partial = true; try { render(); } finally { S.partial = false; } return;
    }
    if (e.target.dataset.a === 'cq') { C.q = e.target.value; var pos = e.target.selectionStart; render(); var n = root.querySelector('.r-search'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (x) {} } });
  root.addEventListener('change', function (e) {
    var el = e.target, a = el.dataset.a; if (!a) return;
    if (a === 'round' || a === 'sign' || a === 'nightBack') S[a] = el.checked;
    else if (a === 'group') S.group = el.value;
    else if (a === 'seats') S.seats = Math.max(0, parseInt(el.value, 10) || 0);
    else if (a === 'km') S.km = Math.max(0, parseFloat(el.value) || 0);
    else return;
    render();
  });
  window.CBI_ride = { show: function () { if (!root.innerHTML) render(); }, _parse: parse };
  render(); loadCust();
})();
