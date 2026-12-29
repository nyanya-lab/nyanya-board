// 💳 카드 승인내역 올리기 (냐냐 가계부 전용, 가계부 설정 '가져오기' 탭 — 2026-10-22 냐냐 요청)
// BC카드 홈페이지·앱 '승인내역' 엑셀(.xls, 칸: 승인일시 · 승인카드 · 이용카드 · 승인번호 · 가맹점명 · 승인금액 · 이용구분 · 접수현황 · 결제일 · 취소일자/취소금액)
//   → 승인취소(접수현황 '취소' 또는 취소금액 = 승인금액)는 빼고, 부분취소는 남은 금액만 지출로.
//   → 이미 가계부에 있는 건 건너뜀: ① 전에 올린 것(기록 id = bc-승인번호-날짜) ② 같은 날 · 같은 자산 · 같은 금액 기록
//      ③ 같은 날 같은 자산 기록 몇 개를 합친 금액이 같음 (예: 이마트 55,860원을 3건으로 나눠 적은 것)
//      ④ 반대로 그날 승인 몇 개를 가계부에 한 건으로 합쳐 적은 것 (예: 인형뽑기 5,000+1,000+1,000 → 7,000원 한 건)
//   → 같은 날 같은 가게 여러 번(인형뽑기·노래방)은 한 건으로 합침 (문화생활·오락 같은 곳은 기본으로, 줄마다 [합치기]/[나누기]) → bcNo = "승인번호1,승인번호2…"
//   → 분류는 전에 같은 가게(메모 note)를 적은 분류로 미리 골라 둠 (❤️ 공통비용이었으면 공통 분류까지). 단 음식점·배달앱은 빈칸, 평일 11:00~14:30이면 '점심'.
//     내용은 빈칸 · 메모는 가게 이름으로 채워 두고 미리보기에서 고칠 수 있음. 날짜 옆 요일·시간. 미리보기에서 바꾸고 [기록하기].
//   기록 = { kind expense, amount, date, account, cat, sub, memo "", note 가맹점명, src "BC카드", bcNo 승인번호 } (공통이면 cat '💙 공통비용' + common·ccat·csub)
//   → ✂️ 승인 한 건을 금액별로 나눠 적기 (2026-11-02 냐냐 요청): 금액 칸 ✂️ → 줄마다 금액·분류·소분류·내용·메모, 마지막 줄은 나머지 금액 자동. 기록 id = bc-… / bc-…-s1, bcNo는 같은 번호라 다시 올려도 안 겹침.
//   → 🤲 분류에서 '🤲 받을 돈'을 고르면 소분류 칸이 이름 칸 (recv.js): 그 금액은 받을 돈으로, 짝 기록 {기록 id}-rv. 이름을 안 적으면 분류를 안 고른 것처럼 빠짐.
//   → 🔁 매월 반복으로 들어간 기록(id rp-)과 같은 카드·같은 금액이 앞뒤 7일 안에 있으면 (날짜가 달라도, 2026-11-02 냐냐: 농협 213,400원) 체크를 빼 둠. 전에 다른 분류로 적던 가게면 우연이니 그대로 (티머니 11,100원 ≠ 아이클라우드).
// 파일은 이 브라우저에서만 읽고 저장소에 안 올라감.
import { recvPair, RECV_CAT } from "./recv.js?v=20261110c";
const SHEETJS = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
const norm = (s) => String(s || "").replace(/\s+/g, "");
const num = (v) => typeof v === "number" ? v : Number(String(v || "").replace(/[^\d.-]/g, "")) || 0;
// 가게 이름 비교용: (주)·㈜·주식회사·공백·끝의 _0 / _가승인 같은 꼬리 떼기
const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const DELIVERY = /우아한형제들|배달의민족|배민|쿠팡이츠|요기요|땡겨요|위메프오/;
// 음식점·배달로 보는 분류 (전에 적은 분류 기준): 점심 · 외식 · 배달 · 식비(장보기는 빼고)
const foodGuess = (g) => !!g && (/점심/.test(g.cat) || (/외식|배달|식비/.test(`${g.sub} ${g.ccat} ${g.csub}`) && !/장보기/.test(`${g.sub} ${g.csub}`)));
const shopKey = (s) => norm(s).replace(/\(주\)|㈜|주식회사/g, "").replace(/_[^_]*$/, "").toLowerCase();

// 엑셀 → [{ no, date, time, shop, amount, cancel }] (취소 건도 cancel 표시해서 같이 돌려줌)
export async function readCardFile(file) {
  const XLSX = await import(SHEETJS);
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    const hi = rows.findIndex((r) => r.some((c) => norm(c) === "승인번호") && r.some((c) => norm(c) === "가맹점명"));
    if (hi < 0) continue;
    const head = rows[hi].map(norm), col = (f) => head.findIndex(f);
    const c = { when: col((h) => h.startsWith("승인일")), no: col((h) => h === "승인번호"), shop: col((h) => h === "가맹점명"), amt: col((h) => h.startsWith("승인금액")),
      st: col((h) => h.startsWith("접수현황")), cancel: col((h) => h.startsWith("취소")) };
    if (c.when < 0 || c.shop < 0 || c.amt < 0) continue;
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      const m = /(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})\D*(\d{1,2}:\d{2}(?::\d{2})?)?/.exec(String(r[c.when]));
      if (!m) continue;
      const amount = num(r[c.amt]); if (!amount) continue;
      const cm = /(-?[\d,]+)\s*원/.exec(String(c.cancel >= 0 ? r[c.cancel] : "")), cancelAmt = cm ? Math.abs(num(cm[1])) : 0;
      const canceled = (c.st >= 0 && norm(r[c.st]) === "취소") || (cancelAmt && cancelAmt >= amount);
      out.push({ no: c.no >= 0 ? norm(r[c.no]) : "", date: `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, time: m[4] || "",
        shop: String(r[c.shop]).trim(), amount: canceled ? amount : amount - cancelAmt, canceled, partial: !canceled && cancelAmt > 0 });
    }
    if (out.length) return out;
  }
  throw new Error("카드 승인내역 엑셀이 아닌 것 같아요 (승인번호·가맹점명 칸을 못 찾았어요).");
}

export function mountCardImport(root, env) {
  const { esc, won } = env;
  const st = { rows: null, acct: null, pick: {}, merge: {}, splits: {}, busy: false };   // pick[i] = { on, cat, sub } (사람이 바꾼 것), merge[묶음] = 합치기 켬/끔, splits[i] = { n, rows: [{ k, amt }] } 나눠 적기 (마지막 줄 = 나머지)
  const cards = () => [...env.S.accounts.entries()].filter(([, a]) => a && a.type === "card" && !a.hidden);
  const defAcct = () => { const cs = cards(); return (cs.find(([, a]) => /^bc/i.test(a.name || "")) || cs[0] || [null])[0]; };
  // 가게별로 전에 적은 분류 (같은 이름 → 꼬리 뗀 이름)
  //   2026-12-18 냐냐: 제주 여행 때 택시를 ❤️ 공통 › 여행으로 적었더니 그 뒤 평소 택시도 여행으로 잡힘 →
  //   ✈️ 여행으로 적은 건(한 번뿐인 일) 빼고, 최근 5번 중 제일 많이 적은 분류 (같으면 나중 것). 여행으로만 적은 가게는 빈칸
  function lastCats() {
    const exact = {}, loose = {};
    const isTrip = (g) => /여행/.test(`${g.cat} ${g.sub} ${g.ccat} ${g.csub}`);
    [...env.S.money.values()].filter((x) => x && (x.kind === "expense" || !x.kind) && x.note && x.cat && !x.recvTo && !x.recvOf).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.createdAt || 0) - (b.createdAt || 0))
      .forEach((x) => { const g = { cat: x.cat, sub: x.sub || "", common: !!x.common, ccat: x.ccat || "", csub: x.csub || "" }; if (isTrip(g)) return; (exact[norm(x.note)] ||= []).push(g); (loose[shopKey(x.note)] ||= []).push(g); });
    const pick = (list) => {
      if (!list) return null;
      const recent = list.slice(-5), key = (g) => [g.cat, g.sub, g.common, g.ccat, g.csub].join("|"), n = {};
      recent.forEach((g) => { n[key(g)] = (n[key(g)] || 0) + 1; });
      return recent.reduce((best, g) => (n[key(g)] >= n[key(best)] ? g : best), recent[0]);
    };
    return (shop) => pick(exact[norm(shop)]) || pick(loose[shopKey(shop)]) || null;
  }
  // 이미 있는 것 찾기 → 각 승인에 have: "id" | "same" | "sum:n" | null
  function view() {
    if (!st.rows) return null;
    const acct = st.acct || defAcct(), S = env.S, guess = lastCats();
    const live = st.rows.map((r, i) => ({ ...r, i })).filter((r) => !r.canceled);
    const used = new Set(), byDay = {};
    S.money.forEach((x, id) => { if (x && x.account === acct && (x.kind === "expense" || !x.kind || x.inst) && !x.bcNo && !(x.inst && x.inst.i > 1)) (byDay[x.inst ? x.inst.d : x.date] ||= []).push({ id, amt: Number(x.inst ? x.inst.t : x.amount) || 0 }); });   // 💳 할부로 적은 건 첫 회차를 전체 금액으로 견줌
    const nos = new Set(); S.money.forEach((x) => { if (x && x.bcNo) String(x.bcNo).split(",").forEach((n) => nos.add(n)); });   // 전에 올린 승인번호 (합친 건 "1,2,3")
    live.forEach((r) => { r.id = `bc-${r.no || r.time.replace(/\D/g, "")}-${r.date.replace(/-/g, "")}`; if (S.money.has(r.id) || (r.no && nos.has(r.no))) r.have = "id"; });
    live.forEach((r) => { if (r.have) return; const c = (byDay[r.date] || []).find((x) => !used.has(x.id) && x.amt === r.amount); if (c) { used.add(c.id); r.have = "same"; } });
    live.forEach((r) => {   // 나눠 적은 것: 그날 남은 기록 중 2~6개 합이 같은 것
      if (r.have) return;
      const cand = (byDay[r.date] || []).filter((x) => !used.has(x.id) && x.amt > 0 && x.amt < r.amount);
      const hit = (function find(start, left, picked) {
        if (left === 0 && picked.length >= 2) return picked;
        if (left <= 0 || picked.length >= 6) return null;
        for (let k = start; k < cand.length; k++) { const f = find(k + 1, left - cand[k].amt, picked.concat(cand[k])); if (f) return f; }
        return null;
      })(0, r.amount, []);
      if (hit) { hit.forEach((x) => used.add(x.id)); r.have = `sum:${hit.length}`; }
    });
    Object.entries(byDay).forEach(([day, recs]) => recs.forEach((x) => {   // 반대로 합쳐 적은 것: 가계부 기록 1개 = 그날 승인 2~6개 합 (같은 가게 먼저)
      if (used.has(x.id)) return;
      const left = live.filter((r) => !r.have && r.date === day && r.amount < x.amt);
      const groups = Object.values(left.reduce((g, r) => ((g[shopKey(r.shop)] ||= []).push(r), g), {})).concat([left]);
      for (const cand of groups) {
        const hit = (function find(start, rest, picked) {
          if (rest === 0 && picked.length >= 2) return picked;
          if (rest <= 0 || picked.length >= 6) return null;
          for (let k = start; k < cand.length; k++) { const f = find(k + 1, rest - cand[k].amount, picked.concat(cand[k])); if (f) return f; }
          return null;
        })(0, x.amt, []);
        if (hit) { used.add(x.id); hit.forEach((r) => { r.have = `merged:${hit.length}`; }); return; }
      }
    }));
    // 분류 미리 고르기: 전에 같은 가게를 적은 분류. 단 음식점·배달앱은 비워 둠 (냐냐 요청) — 평일 점심때(11:00~14:30)면 '점심'
    //   전에 적은 적 없는 가게도 평일 점심때면 '점심', 아니면 빈칸
    const lunchCat = env.cats("expense").find((c) => /점심/.test(c)) || "";
    const dayGap = (a, b) => Math.abs(new Date(`${a}T00:00`) - new Date(`${b}T00:00`)) / 864e5;
    const repeatOf = (r, g0) => {
      if (r.have) return null;
      for (const [id, x] of S.money) if (id.startsWith("rp-") && !used.has(id) && x && x.account === acct && Number(x.amount) === r.amount && dayGap(x.date, r.date) <= 7 && (!g0 || (!g0.common && g0.cat === x.cat))) { used.add(id); return x; }
      return null;
    };
    live.forEach((r) => {
      const g0 = guess(r.shop), g = g0 || {}, p = st.pick[r.i] || {}, d = new Date(`${r.date}T00:00`).getDay(), hm = r.time.slice(0, 5);
      r.rp = repeatOf(r, g0);
      r.dow = DOW[d];
      const lunch = d >= 1 && d <= 5 && hm >= "11:00" && hm <= "14:30", food = DELIVERY.test(r.shop) || foodGuess(g0);
      let cat = g.common ? env.commonCatName() : g.cat || "", sub = g.common ? (g.ccat ? `${g.ccat}|${g.csub}` : "") : g.sub || "";
      if (food || !g0) { cat = lunch && lunchCat ? lunchCat : ""; sub = ""; }
      if (r.rp) { cat = r.rp.cat || ""; sub = r.rp.sub || ""; }
      r.cat = p.cat ?? cat; r.sub = p.sub ?? sub; r.on = p.on ?? !r.rp;
      setRecv(r, p);
      r.memo = p.memo ?? ""; r.note = p.note ?? r.shop;   // 내용은 비우고, 메모엔 가게 이름 (냐냐가 지금까지 적던 대로)
    });
    // 🧸 같은 날 같은 가게에서 여러 번 = 한 건으로 합치기 (인형뽑기·노래방처럼). 기본: 문화생활·오락 같은 곳만 켬, 줄마다 [합치기]/[나누기]
    const fresh = live.filter((r) => !r.have), grp = {};
    fresh.forEach((r) => { (grp[`g:${r.date}:${norm(r.shop)}`] ||= []).push(r); });
    const fun = (r) => /문화/.test(r.cat) || /^문화생활\|/.test(r.sub) || /인형|뽑기|오락|노래|코인|게임|포토|사진/.test(r.shop);
    const news = [];
    fresh.forEach((r) => {
      const gk = `g:${r.date}:${norm(r.shop)}`, items = grp[gk];
      if (items.length < 2) { news.push(r); return; }
      if (items[0] !== r) return;   // 묶음은 첫 줄에서 한꺼번에 (따로 둘 때도 붙여서 보여 줌)
      if (!(st.merge[gk] ?? items.every(fun))) { items.forEach((x, k) => news.push({ ...x, grp: gk, gn: items.length, first: k === 0, last: k === items.length - 1 })); return; }
      const p = st.pick[gk] || {}, byTime = items.slice().sort((a, b) => a.time.localeCompare(b.time));
      const mg = { ...r, i: gk, amount: items.reduce((a, x) => a + x.amount, 0), nos: items.map((x) => x.no).filter(Boolean), parts: byTime, partial: items.some((x) => x.partial),
        cat: p.cat ?? r.cat, sub: p.sub ?? r.sub, on: p.on ?? true, memo: p.memo ?? "", note: p.note ?? r.shop };
      setRecv(mg, p); news.push(mg);
    });
    // ✂️ 나눠 적기: 한 줄을 여러 줄로. 한 승인은 다 같이 들어가야 해서(다시 올리면 승인번호로 건너뜀) 금액이 안 맞거나 분류를 안 고른 줄이 있으면 묶음 전체를 뺌(hold)
    const lines = news.flatMap((r) => {
      const sp = st.splits[r.i]; if (!sp) return [r];
      const left = sp.rows.slice(0, -1).reduce((a, x) => a - x.amt, r.amount);
      const kids = sp.rows.map((x, n) => {
        const last = n === sp.rows.length - 1, i = `${r.i}~${x.k}`, p = st.pick[i] || {};
        const kid = { ...r, i, sp: r.i, spN: n, spLast: last, spTotal: r.amount, amount: last ? left : x.amt, id: n ? `${r.id}-s${x.k}` : r.id, first: r.first && !n, last: r.last && last,
          cat: p.cat ?? r.cat, sub: p.sub ?? r.sub, memo: p.memo ?? r.memo, note: p.note ?? r.note };
        setRecv(kid, p);
        return kid;
      });
      const hold = kids.some((x) => x.amount <= 0 || noCat(x));
      kids.forEach((x) => { x.hold = hold; x.bad = x.amount <= 0; });
      return kids;
    });
    const dates = st.rows.map((r) => r.date).sort();
    return { acct, live, news: lines, haves: live.filter((r) => r.have), canceled: st.rows.filter((r) => r.canceled).length, from: dates[0], to: dates[dates.length - 1] };
  }
  const isCc = (cat) => cat && cat === env.commonCatName();
  // 🤲 받을 돈: 소분류 칸 자리에 이름 칸
  const setRecv = (r, p) => { r.recv = p.recv ?? ""; };
  const noCat = (r) => !r.cat || (r.cat === RECV_CAT && !(r.recv || "").trim());
  const recvSel = (r) => `<input type="text" data-ci="recv" data-i="${esc(r.i)}" list="recvNames" maxlength="20" autocomplete="off" value="${esc(r.recv)}" placeholder="받을 사람" aria-label="받을 사람 이름">`;
  function subOpts(r) {
    if (isCc(r.cat)) {
      const cc = env.commonCats() || [];
      return '<option value="">공통 분류 -</option>' + cc.map((c) => (c.s && c.s.length ? c.s : [""]).map((s) => { const v = `${c.n}|${s}`; return `<option value="${esc(v)}"${v === r.sub ? " selected" : ""}>${esc(c.n + (s ? " · " + s : ""))}</option>`; }).join("")).join("");
    }
    const list = r.cat ? env.subs("expense", r.cat).slice() : []; if (r.sub && !list.includes(r.sub)) list.push(r.sub);
    return '<option value="">-</option>' + list.map((s) => `<option${s === r.sub ? " selected" : ""}>${esc(s)}</option>`).join("");
  }
  function render() {
    // 다시 그려도 보던 자리·고르던 칸 그대로 (예전엔 맨 위로 튀었음)
    const tbl = root.querySelector(".ci-tbl"), dlg = root.closest("dialog"), keep = { t: tbl ? tbl.scrollTop : 0, d: dlg ? dlg.scrollTop : 0, w: window.scrollY };
    const fa = document.activeElement, focus = fa && root.contains(fa) && fa.dataset.ci ? [fa.dataset.ci, fa.dataset.i] : null;
    draw();
    const t2 = root.querySelector(".ci-tbl"); if (t2) t2.scrollTop = keep.t; if (dlg) dlg.scrollTop = keep.d; if (!dlg) window.scrollTo(0, keep.w);
    if (focus) { const el = [...root.querySelectorAll(`[data-ci="${focus[0]}"]`)].find((x) => x.dataset.i === focus[1]); if (el) el.focus({ preventScroll: true }); }
  }
  function goHtml(v) {
    const ready = v.news.filter((r) => r.on && !noCat(r) && !r.hold), blank = v.news.filter((r) => r.on && noCat(r)).length, held = new Set(v.news.filter((r) => r.on && r.hold).map((r) => r.sp)).size;
    return `<button class="btn" type="button" data-ci="go"${st.busy || !ready.length ? " disabled" : ""}>${st.busy ? "기록하는 중…" : `💳 ${ready.length}건 기록하기`}</button>
          ${blank ? `<span class="small" style="color:var(--danger)">분류를 안 고른 ${blank}건은 빼고 넣어요</span>` : ""}
          ${held ? `<span class="small" style="color:var(--danger)">✂️ 금액·분류를 다 맞춰야 들어가요 (${held}건 대기)</span>` : ""}
          ${env.close ? `<button class="btn ghost ci-close" type="button" data-ci="close">닫기</button>` : ""}`;
  }
  const leftText = (r) => `${r.amount < 0 ? "-" : ""}${won(r.amount)}`;
  function draw() {
    const v = view();
    let h = `<div class="panel-head"><div>${env.dialog ? "" : "<h3>💳 카드 승인내역 올리기</h3>"}<span class="muted small">BC카드 홈페이지·앱의 <b>승인내역</b> 엑셀을 올리면 승인취소는 빼고, 가계부에 아직 없는 것만 지출로 넣어요. 분류는 전에 같은 가게를 적은 대로 골라 둬요.</span></div></div>
      <label class="btn ghost" style="align-self:flex-start;cursor:pointer">📂 승인내역 엑셀 고르기<input type="file" accept=".xls,.xlsx" data-ci="file" hidden></label>`;
    if (v) {
      const cs = cards();
      h += `<div class="imp-sum"><span>📅 ${esc(v.from)} ~ ${esc(v.to)}</span><span>승인 <b>${st.rows.length}</b></span><span>취소 빠짐 <b>${v.canceled}</b></span><span>이미 있음 <b>${v.haves.length}</b></span><span>새로 <b>${v.news.filter((r) => !r.spN).length}</b></span></div>
        <label class="small">카드 자산 <select data-ci="acct">${cs.map(([id, a]) => `<option value="${esc(id)}"${id === v.acct ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>`;
      if (v.news.length) {
        h += `<div class="ci-tbl"><div class="ci-row ci-th"><span></span><span>날짜</span><span>가게</span><span>금액</span><span>분류</span><span>소분류</span><span>내용</span><span>메모</span></div>
          ${v.news.map((r) => `<div class="ci-row${r.on && (noCat(r) || r.bad) ? " bad" : ""}${r.on ? "" : " off"}${r.sp != null ? " ci-cutrow" : ""}${r.grp ? ` ci-g${r.first ? " ci-g1" : ""}${r.last ? " ci-gz" : ""}` : ""}${r.parts ? " ci-m" : ""}" data-row="${esc(r.i)}">${r.spN ? "<span></span>" : `<input type="checkbox" data-ci="on" data-i="${esc(r.sp ?? r.i)}"${r.on ? " checked" : ""} aria-label="넣기">`}
            <span class="mono">${r.spN ? "" : `${esc(r.date.slice(5))}<span class="ci-dow${r.dow === "토" || r.dow === "일" ? " we" : ""}">(${r.dow})</span>${r.parts ? "" : `<br><span class="muted small">${esc(r.time.slice(0, 5))}</span>`}`}</span>
            ${r.spN ? `<span class="ci-shop muted">↳ 나눈 줄 <button type="button" class="ci-mg" data-ci="cutdel" data-i="${esc(r.i)}" aria-label="이 줄 빼기">×</button></span>` : `<span class="ci-shop">${esc(r.shop)}${r.partial ? ' <span class="muted small">(부분취소)</span>' : ""}
              ${r.parts ? `<br><span class="ci-parts">🧸 ${r.parts.length}건 합: ${r.parts.map((x) => `${esc(x.time.slice(0, 5))} ${esc(won(x.amount))}`).join(" + ")}</span> <button type="button" class="ci-mg" data-ci="split" data-g="${esc(r.i)}">나누기</button>`
                : r.grp ? `<br><span class="ci-parts">같은 날 같은 가게 ${r.gn}건</span>${r.first ? ` <button type="button" class="ci-mg" data-ci="join" data-g="${esc(r.grp)}">합치기</button>` : ""}` : ""}
              ${r.rp && !r.parts ? `<br><span class="ci-parts">🔁 ${esc(r.rp.date.slice(5))} 반복 기록과 금액이 같아서 뺐어요. 다른 거면 체크해 주세요</span>` : ""}
              ${r.sp != null ? `<br><span class="ci-parts">✂️ 전체 ${esc(won(r.spTotal))}</span> <button type="button" class="ci-mg" data-ci="cutadd" data-g="${esc(r.sp)}">＋ 줄 더</button><button type="button" class="ci-mg" data-ci="cutoff" data-g="${esc(r.sp)}">안 나누기</button>` : ""}</span>`}
            ${r.sp == null ? `<span class="ci-amt"><button type="button" class="ci-cut" data-ci="cut" data-g="${esc(r.i)}" title="금액 나눠 적기" aria-label="금액 나눠 적기">✂️</button>${esc(won(r.amount))}</span>`
              : r.spLast ? `<span class="ci-amt" data-left><b>${esc(leftText(r))}</b><br><span class="muted small">나머지</span></span>`
              : `<input type="text" class="ci-amt-in" inputmode="numeric" autocomplete="off" data-ci="amt" data-i="${esc(r.i)}" value="${r.amount ? r.amount.toLocaleString() : ""}" placeholder="금액" aria-label="나눌 금액">`}
            <select data-ci="cat" data-i="${esc(r.i)}" aria-label="분류"><option value="">-</option>${env.cats("expense").concat(RECV_CAT).map((c) => `<option${c === r.cat ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
            ${r.cat === RECV_CAT ? recvSel(r) : `<select data-ci="sub" data-i="${esc(r.i)}" aria-label="소분류"${r.cat ? "" : " disabled"}>${subOpts(r)}</select>`}
            <input type="text" data-ci="memo" data-i="${esc(r.i)}" value="${esc(r.memo)}" maxlength="80" placeholder="내용" aria-label="내용">
            <input type="text" data-ci="note" data-i="${esc(r.i)}" value="${esc(r.note)}" maxlength="500" placeholder="메모" aria-label="메모"></div>`).join("")}</div>
          <div class="row ci-go" style="flex:0 0 auto;align-items:center;gap:10px;flex-wrap:wrap">${goHtml(v)}</div>`;
      } else h += `<p class="small" style="margin:0">✅ 새로 넣을 게 없어요. 다 가계부에 있어요.</p>`;
      if (v.haves.length) h += `<details class="small"><summary>이미 있어서 건너뛰는 ${v.haves.length}건 보기</summary><div class="ci-tbl" style="margin-top:6px">${v.haves.map((r) => `<div class="ci-row ci-have"><span></span><span class="mono">${esc(r.date.slice(5))}</span><span class="ci-shop">${esc(r.shop)}</span><span class="ci-amt">${esc(won(r.amount))}</span><span class="muted">${r.have === "id" ? "전에 올림" : r.have === "same" ? "같은 날 같은 금액" : r.have.startsWith("sum") ? `가계부에 ${r.have.slice(4)}건으로 나눠 적음` : `가계부에 ${r.have.slice(7)}건 합쳐 적음`}</span><span></span></div>`).join("")}</div></details>`;
    }
    root.innerHTML = h;
    env.recv.fillNames();
  }
  root.addEventListener("change", async (e) => {
    const t = e.target, k = t.dataset.ci, i = t.dataset.i;
    if (k === "file" && t.files[0]) {
      try { st.rows = await readCardFile(t.files[0]); st.pick = {}; st.merge = {}; st.splits = {}; env.toast("승인내역을 읽었어요. 아래에서 확인해 주세요."); }
      catch (err) { env.toast(err.message || "엑셀을 읽지 못했어요."); }
    } else if (k === "acct") st.acct = t.value;
    else if (k === "on") (st.pick[i] ||= {}).on = t.checked;
    else if (k === "cat") { (st.pick[i] ||= {}).cat = t.value; st.pick[i].sub = ""; }
    else if (k === "sub") (st.pick[i] ||= {}).sub = t.value;
    else if (k === "memo" || k === "note") { (st.pick[i] ||= {})[k] = t.value; return; }   // 적는 칸은 다시 그리지 않음 (다음 칸으로 넘어갈 때 안 끊기게)
    else return;
    render();
  });
  // ✂️ 나눌 금액: 적는 동안엔 칸을 다시 그리지 않고 나머지·빨간 줄·기록 버튼만 고침 (포커스·클릭이 안 끊기게)
  root.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.ci === "recv") {   // 🤲 적는 동안 안 다시 그림 (바로 [기록하기]를 눌러도 안 끊기게)
      (st.pick[t.dataset.i] ||= {}).recv = t.value;
      const v = view(), r = v.news.find((x) => String(x.i) === t.dataset.i);
      if (r) t.closest(".ci-row").classList.toggle("bad", r.on && (noCat(r) || r.bad));
      root.querySelector(".ci-go").innerHTML = goHtml(v);
      return;
    }
    if (t.dataset.ci !== "amt") return;
    const at = t.dataset.i.lastIndexOf("~"), g = t.dataset.i.slice(0, at), k = +t.dataset.i.slice(at + 1), x = st.splits[g] && st.splits[g].rows.find((y) => y.k === k); if (!x) return;
    x.amt = num(t.value); t.value = x.amt ? x.amt.toLocaleString() : "";
    const v = view();
    v.news.filter((r) => String(r.sp) === g).forEach((r) => {
      const row = [...root.querySelectorAll(".ci-row[data-row]")].find((el) => el.dataset.row === String(r.i)); if (!row) return;
      row.classList.toggle("bad", r.on && (noCat(r) || r.bad));
      const left = row.querySelector("[data-left] b"); if (left) left.textContent = leftText(r);
    });
    root.querySelector(".ci-go").innerHTML = goHtml(v);
  });
  const focusAmt = (i) => { const el = [...root.querySelectorAll('[data-ci="amt"]')].find((x) => x.dataset.i === i); if (el) el.focus(); };
  // 📋 분류 복사·붙여넣기: 분류·소분류 칸에서 Ctrl+C → 그 줄의 분류+소분류를 기억, 다른 줄 분류·소분류 칸에서 Ctrl+V
  //   (클립보드에 '분류 / 소분류' 글자도 넣어 둠. 기억한 게 없으면 클립보드 글자로 같은 이름 분류를 찾음)
  let clip = null;
  root.addEventListener("keydown", (e) => {
    const t = e.target, k = t.dataset && t.dataset.ci;
    if (!(k === "cat" || k === "sub") || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = String(e.key).toLowerCase(), i = t.dataset.i;
    const rowOf = (el) => el.closest(".ci-row"), val = (el, c) => (rowOf(el).querySelector(`[data-ci="${c}"]`) || {}).value || "";
    if (key === "c") {
      e.preventDefault(); clip = { cat: val(t, "cat"), sub: val(t, "sub") };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(clip.cat + (clip.sub ? " / " + clip.sub.replace("|", " · ") : "")).catch(() => {});
      env.toast(clip.cat ? `📋 분류 복사: ${clip.cat}` : "이 줄은 분류가 비어 있어요."); return;
    }
    if (key !== "v") return;
    e.preventDefault();
    const put = (c) => { if (!c || !c.cat) return; (st.pick[i] ||= {}).cat = c.cat; st.pick[i].sub = c.sub || ""; render(); };
    if (clip) { put(clip); return; }
    if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then((txt) => {
      const [c0] = String(txt).split(/\s*\/\s*|\t/), cat = env.cats("expense").find((c) => c === c0.trim() || c.replace(/^\S+\s/, "") === c0.trim());
      if (cat) put({ cat, sub: "" }); else env.toast("붙여넣을 분류를 못 찾았어요. 먼저 다른 줄 분류 칸에서 Ctrl+C를 눌러 주세요.");
    }).catch(() => {});
  });
  root.addEventListener("click", async (e) => {
    if (e.target.closest('[data-ci="close"]')) { env.close(); return; }
    const mg = e.target.closest('[data-ci="join"], [data-ci="split"]');
    if (mg) { st.merge[mg.dataset.g] = mg.dataset.ci === "join"; render(); return; }
    const cut = e.target.closest('[data-ci="cut"], [data-ci="cutadd"], [data-ci="cutoff"], [data-ci="cutdel"]');
    if (cut) {
      const c = cut.dataset.ci, at = c === "cutdel" ? cut.dataset.i.lastIndexOf("~") : -1, g = c === "cutdel" ? cut.dataset.i.slice(0, at) : cut.dataset.g, sp = st.splits[g];
      if (c === "cut") { st.splits[g] = { n: 2, rows: [{ k: 0, amt: 0 }, { k: 1, amt: 0 }] }; render(); focusAmt(`${g}~0`); }
      else if (c === "cutoff") { delete st.splits[g]; render(); }
      else if (c === "cutadd") { const k = sp.n++; sp.rows.splice(sp.rows.length - 1, 0, { k, amt: 0 }); render(); focusAmt(`${g}~${k}`); }
      else { const k = +cut.dataset.i.slice(at + 1); sp.rows = sp.rows.filter((y) => y.k !== k); if (sp.rows.length < 2) delete st.splits[g]; render(); }
      return;
    }
    if (!e.target.closest('[data-ci="go"]') || st.busy) return;
    const be = env.backend(), v = view(); if (!be || !v) return;
    const list = v.news.filter((r) => r.on && !noCat(r) && !r.hold); if (!list.length) return;
    if (!confirm(`💳 ${list.length}건 (${won(list.reduce((a, r) => a + r.amount, 0))})을 가계부에 넣을까요?`)) return;
    st.busy = true; render();
    try {
      const p = {}, t0 = Date.now(), news = [];
      list.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).forEach((r, n) => {
        const doc = { kind: "expense", amount: r.amount, date: r.date, account: v.acct, cat: r.cat, sub: r.sub || null, memo: (r.memo || "").trim(), note: (r.note || "").trim() || null, cur: null, toAccount: null, createdAt: t0 + n, src: "BC카드", bcNo: (r.nos ? r.nos.join(",") : r.no) || null, common: null, ccat: null, csub: null, recvTo: null };
        if (r.cat === RECV_CAT) {
          const to = env.recv.idOf(r.recv), nd = env.recv.newDoc(to);
          doc.cat = env.recv.storeCat(); doc.sub = null; doc.recvTo = to; p[`money/${r.id}-rv`] = recvPair(r.id, doc, to, t0 + n);
          if (nd) { p[`accounts/${to}`] = nd; news.push(to); }
        }
        if (isCc(r.cat)) { const [cc, cs] = (r.sub || "").split("|"); Object.assign(doc, { sub: null, common: true, ccat: cc || null, csub: cs || null }); }
        p[`money/${r.id}`] = doc;
      });
      await be.rootUpdate(p);
      news.forEach((id) => env.recv.done(id));
      env.toast(`💳 ${list.length}건을 기록했어요.`);
      st.pick = {};
    } catch (err) { env.toast("기록하다가 멈췄어요. 다시 누르면 이미 들어간 건 건너뛰어요."); }
    st.busy = false; render(); env.render();
  });
  return { render };
}
