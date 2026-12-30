import { store, json, body, normalizeTel } from "./_lib.mjs";
import { verifyAdmin } from "./_auth.mjs";

const REVIEW_PREFIX = "review/";

export async function handler(event) {
  const method = event.httpMethod;

  if (method === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization"
      },
      body: ""
    };
  }

  if (method === "GET") {
    const params = event.queryStringParameters || {};
    const admin = params.admin === "1";

    if (admin && !verifyAdmin(event)) {
      return json(401, { ok: false, message: "관리자 인증이 필요합니다." });
    }

    try {
      const result = await store.list({ prefix: REVIEW_PREFIX });
      const reviews = [];

      for (const blob of result?.blobs || []) {
        const review = await store.get(blob.key, { type: "json" });
        if (!review) continue;
        if (admin || review.status === "approved") {
          reviews.push(review);
        }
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
    const rating = Number(data.rating);
    const content = String(data.content || "").trim();

    if (!orderNo || !tel || !Number.isInteger(rating) || rating < 1 || rating > 5 || content.length < 5 || content.length > 1000) {
      return json(400, { ok: false, message: "예약정보, 별점 또는 후기 내용을 확인해 주세요. 후기는 5~1,000자로 작성해 주세요." });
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
      const existing = await store.get(key, { type: "json" });
      if (existing) {
        return json(409, { ok: false, message: "이 예약으로 작성된 후기가 이미 있습니다." });
      }

      const name = String(booking.name || "손님").trim();
      const maskedName = name.length <= 1 ? name : name.slice(0, 1) + "*".repeat(Math.min(name.length - 1, 3));

      const review = {
        orderNo,
        name: maskedName,
        course: String(booking.course || ""),
        rating,
        content,
        status: "pending",
        createdAt: new Date().toISOString()
      };

      const result = await store.setJSON(key, review, { onlyIfNew: true });
      if (!result.modified) {
        return json(409, { ok: false, message: "이미 후기가 등록되어 있습니다." });
      }

      return json(201, { ok: true, message: "후기가 접수되었습니다. 관리자 확인 후 공개됩니다." });
    } catch (error) {
      console.error("후기 등록 오류:", error);
      return json(500, { ok: false, message: "후기 등록 중 오류가 발생했습니다." });
    }
  }

  if (method === "PATCH") {
    if (!verifyAdmin(event)) {
      return json(401, { ok: false, message: "관리자 인증이 필요합니다." });
    }

    const data = await body(event);
    const orderNo = String(data.orderNo || "").trim();
    const status = String(data.status || "");

    if (!orderNo || !["approved", "hidden"].includes(status)) {
      return json(400, { ok: false, message: "후기 번호 또는 공개 상태가 올바르지 않습니다." });
    }

    try {
      const key = REVIEW_PREFIX + orderNo;
      const review = await store.get(key, { type: "json" });
      if (!review) return json(404, { ok: false, message: "후기를 찾을 수 없습니다." });

      review.status = status;
      review.moderatedAt = new Date().toISOString();
      await store.setJSON(key, review);

      return json(200, { ok: true, review });
    } catch (error) {
      console.error("후기 상태 변경 오류:", error);
      return json(500, { ok: false, message: "후기 상태 변경에 실패했습니다." });
    }
  }

  return json(405, { ok: false, message: "Method Not Allowed" });
}
