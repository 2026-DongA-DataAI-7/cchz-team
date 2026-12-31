// https://www.data.go.kr/data/15081808/openapi.do
// Server only. Never log the request URL (it contains serviceKey) or taxpayer details.
import { fail } from "../../infrastructure/fail.js";
export async function checkNts(
  biz,
  send = fetch,
  key = process.env.NTS_SERVICE_KEY,
) {
  if (!key?.trim()) fail("국세청 서비스 키가 설정되지 않았습니다.", 503);
  const number = biz.number;
  async function query(method, body) {
    const url = new URL(
      "https://api.odcloud.kr/api/nts-businessman/v1/" + method,
    );
    url.searchParams.set("serviceKey", decodeURIComponent(key.trim()));
    url.searchParams.set("returnType", "JSON");
    const r = await send(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw Error();
    const result = await r.json(),
      row = result.data?.[0];
    if (result.status_code !== "OK" || row?.b_no !== number) throw Error();
    return row;
  }
  try {
    const identity = await query("validate", {
      businesses: [
        {
          b_no: number,
          start_dt: biz.opened.replaceAll("-", ""),
          p_nm: biz.representative,
          b_nm: biz.company,
        },
      ],
    });
    const status = await query("status", { b_no: [number] });
    if (!["01", "02"].includes(identity.valid)) throw Error();
    return {
      matches: identity.valid === "01",
      code: status.b_stt_cd || "",
      label:
        { "01": "계속사업자", "02": "휴업자", "03": "폐업자" }[
          status.b_stt_cd
        ] || "확인 불가",
      at: new Date().toISOString(),
    };
  } catch {
    fail(
      "국세청 조회를 완료하지 못했습니다. 서비스 키와 활용 승인 상태를 확인하세요.",
      502,
    );
  }
}
