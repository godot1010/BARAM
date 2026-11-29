// Cloudflare Pages Function: 한국관광공사 관광빅데이터 → /api/datalab (2026-11-30)
// 주간 유튜브 영상('이번 주 뜨는 여행지 + 주말 축제')을 만들 때 내 컴퓨터에서 자료를 받으려고 만든 통로.
// - 미리보기 주소(*.baram-bh4.pages.dev)에서만 열린다. 실제 사이트에서는 404 (앱은 아직 쓰지 않음).
// - 키는 Cloudflare 비밀 TOUR_API_SERVICE_KEY (코드에 넣지 않음, 응답에서도 지움).
// - 공공데이터포털이 해외 IP를 막을 때가 있어 tourapi.js처럼 막히면 구글 서울 중계(RELAY_TOKEN)로 한 번 더.
//
// 쓰는 법: /api/datalab?svc=DataLabService&op=locgoRegnVisitrDDList&startYmd=20261101&endYmd=20261107&numOfRows=1000
//   svc = DataLabService (지역별 방문자 수: metcoRegnVisitrDDList 광역 / locgoRegnVisitrDDList 기초)
//       | TatsCnctrRateService (관광지 집중률 예측: tatsCnctrRatedList)

const ALLOWED = {
  DataLabService: ["metcoRegnVisitrDDList", "locgoRegnVisitrDDList"],
  TatsCnctrRateService: ["tatsCnctrRatedList"],
};
const RELAY_URL = "https://baram-relay-643807720039.asia-northeast3.run.app/";

async function direct(url, ms) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  return { status: res.status, text: await res.text() };
}
async function relay(url, token, ms) {
  const res = await fetch(RELAY_URL, {
    method: "POST",
    signal: AbortSignal.timeout(ms),
    headers: { "content-type": "application/json", "x-relay-token": token },
    body: JSON.stringify({ url }),
  });
  return { status: res.status, text: await res.text() };
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const host = url.hostname;
  const isPreview = host !== "baram-bh4.pages.dev" && host.endsWith(".baram-bh4.pages.dev");
  if (!isPreview) return new Response("NOT_HERE", { status: 404 });
  const key = env.TOUR_API_SERVICE_KEY || "";
  if (!key) return new Response("NO_KEY", { status: 500 });

  const svc = url.searchParams.get("svc") || "";
  const op = url.searchParams.get("op") || "";
  if (!ALLOWED[svc] || !ALLOWED[svc].includes(op)) return new Response("BAD_OP", { status: 400 });

  const q = new URLSearchParams({ serviceKey: key, MobileOS: "ETC", MobileApp: "BARAM", _type: "json" });
  for (const [k, v] of url.searchParams) if (!["svc", "op", "serviceKey"].includes(k)) q.set(k, v);
  const target = `https://apis.data.go.kr/B551011/${svc}/${op}?${q}`;

  let out = null, how = "direct";
  try {
    out = await direct(target, 6000);
    if ([502, 503, 504, 520, 522, 524].includes(out.status)) throw new Error("retry");
  } catch {
    if (env.RELAY_TOKEN) {
      how = "relay";
      try { out = await relay(target, env.RELAY_TOKEN, 9000); } catch (e) { out = null; }
    }
  }
  if (!out) return new Response("UPSTREAM_FAIL", { status: 502 });
  const text = out.text.split(key).join("(KEY)").split(encodeURIComponent(key)).join("(KEY)");
  return new Response(text, {
    status: out.status,
    headers: { "content-type": "application/json; charset=utf-8", "x-baram-how": how, "cache-control": "no-store" },
  });
}
