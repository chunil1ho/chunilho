import { store, json, body, normalizeTel } from "./_lib.mjs";

const REVIEW_PREFIX = "review/";

export async function handler(event) {
  const method = event.httpMethod;

  if (method === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      },
      body: ""
    };
  }

  if (method === "GET") {
    try {
      const result = await store.list({ prefix: REVIEW_PREFIX });
      const reviews = [];

      for (const blob of result?.blobs || []) {
        const review = await store.get(blob.key, { type: "json" });
        if (review) reviews.push(review);
      }

      reviews.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return json(200, { ok: true, reviews });
    } catch (error) {
      console.error("후기 목록 조회 오류:", error);
      return json(500, { ok: false, message: "후기 목록을 불러오지 못했습니다." });
    }
  }

  if (method === "POST") {
    const data = await body(event);
    const orderNo = String(data.orderNo || "").trim();
    const tel = normalizeTel(data.tel);
    const content = String(data.content || "").trim();

    if (!orderNo || !tel || content.length < 5 || content.length > 1000) {
      return json(400, { ok: false, message: "예약정보 또는 후기 내용을 확인해 주세요. 후기는 5~1,000자로 작성해 주세요." });
    }

    try {
      const booking = await store.get("booking/" + orderNo, { type: "json" });
      if (!booking || normalizeTel(booking.tel) !== tel) {
        return json(404, { ok: false, message: "예약정보를 확인할 수 없습니다. 예약번호와 전화번호를 확인해 주세요." });
      }

      if (booking.status !== "이용완료") {
        return json(403, { ok: false, message: "이용완료 처리된 예약만 후기를 작성할 수 있습니다." });
      }

      const key = REVIEW_PREFIX + orderNo;
      const name = String(booking.name || "손님").trim();
      const maskedName = name.length <= 1 ? name : name.slice(0, 1) + "*".repeat(Math.min(name.length - 1, 3));

      const review = {
        orderNo,
        name: maskedName,
        course: String(booking.course || ""),
        content,
        createdAt: new Date().toISOString()
      };

      const result = await store.setJSON(key, review, { onlyIfNew: true });
      if (!result.modified) {
        return json(409, { ok: false, message: "이미 후기가 등록되어 있습니다. 예약당 후기는 한 번만 작성할 수 있습니다." });
      }

      return json(201, { ok: true, message: "후기가 등록되었습니다." });
    } catch (error) {
      console.error("후기 등록 오류:", error);
      return json(500, { ok: false, message: "후기 등록 중 오류가 발생했습니다." });
    }
  }


  if (method === "DELETE") {
    const data = await body(event);
    const orderNo = String(data.orderNo || "").trim();
    const tel = normalizeTel(data.tel);

    if (!orderNo || !tel) {
      return json(400, { ok: false, message: "예약번호와 예약자 전화번호를 입력해 주세요." });
    }

    try {
      const booking = await store.get("booking/" + orderNo, { type: "json" });
      if (!booking || normalizeTel(booking.tel) !== tel) {
        return json(404, { ok: false, message: "예약정보를 확인할 수 없습니다. 예약번호와 전화번호를 확인해 주세요." });
      }

      const key = REVIEW_PREFIX + orderNo;
      const review = await store.get(key, { type: "json" });
      if (!review) {
        return json(404, { ok: false, message: "삭제할 후기를 찾을 수 없습니다." });
      }

      await store.delete(key);
      return json(200, { ok: true, message: "작성자 확인 후 후기를 삭제했습니다." });
    } catch (error) {
      console.error("후기 삭제 오류:", error);
      return json(500, { ok: false, message: "후기 삭제 중 오류가 발생했습니다." });
    }
  }

  return json(405, { ok: false, message: "Method Not Allowed" });
}
