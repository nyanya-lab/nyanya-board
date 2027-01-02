// 🔌 연결이 꼬였을 때 스스로 다시 연결 (2027-01-02: 냐냐 컴퓨터에서 보드·왓치로그가 '불러오는 중'에서 멈춤)
// Firebase가 이 브라우저에 적어 두는 메모(firebase:host:… = 지난번 서버 주소, previous_websocket_failure = 실시간 연결 실패 표시)가
// 꼬이면 껐다 켜도 계속 기다리기만 함 → 열 때마다 주소 메모를 지우고, 10초 안에 연결이 안 되면 둘 다 지우고 한 번만 새로고침.
// 그래도 안 되면 맨 위에 [다시 연결]·[점검] 띠. 비밀번호·기록은 안 건드림 (메모는 저절로 다시 생김).
// 쓰는 법: const conn = watchConn("점검 페이지 주소");  … .info/connected가 true면 conn.ok()
const WAIT = 10000, RETRY = "nyanya-conn-retry", AGAIN = 5 * 60 * 1000;
function forget(all) {
  try { Object.keys(localStorage).forEach((k) => { if (k.startsWith("firebase:host:") || (all && k === "firebase:previous_websocket_failure")) localStorage.removeItem(k); }); } catch (e) { /* 무시 */ }
}
export function watchConn(checkUrl) {
  forget(false);
  let done = false, bar = null;
  const retry = () => { forget(true); location.reload(); };
  const show = () => {
    bar = document.createElement("div"); bar.id = "connBar"; bar.setAttribute("role", "status");
    bar.style.cssText = "position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:210;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;justify-content:center;padding:10px 14px;border-radius:12px;background:var(--surface,#fff);color:var(--fg,#17233a);border:1px solid var(--line,#ddd);box-shadow:0 8px 30px rgba(10,16,28,.18);font-size:14px;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box";
    bar.innerHTML = `<span>🔌 <b>서버에 연결이 안 돼요.</b> ${navigator.onLine ? "계속 시도하고 있어요." : "인터넷이 끊긴 것 같아요."}</span><button type="button" style="font:inherit;border:0;border-radius:8px;padding:6px 12px;background:var(--coral,#f0604d);color:#fff;font-weight:600;cursor:pointer">다시 연결</button><a href="${checkUrl}" target="_blank" rel="noopener" style="color:inherit">어디가 막혔는지 점검</a>`;
    bar.querySelector("button").onclick = retry;
    document.body.append(bar);
  };
  setTimeout(() => {
    if (done) return;
    let last = 0, can = true;
    try { last = +sessionStorage.getItem(RETRY) || 0; } catch (e) { can = false; }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");   // 비밀번호를 적는 중이면 새로고침하지 않음
    if (can && navigator.onLine && !typing && Date.now() - last > AGAIN) {
      try { sessionStorage.setItem(RETRY, String(Date.now())); } catch (e) { show(); return; }   // 못 적으면 계속 새로고침될 수 있어서 띠만
      retry();
    } else show();
  }, WAIT);
  return { ok() { done = true; if (bar) { bar.remove(); bar = null; } } };
}
