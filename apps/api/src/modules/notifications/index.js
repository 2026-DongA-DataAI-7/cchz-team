// In-app summaries derived from the current user's own records. No outbound delivery.
export const alerts = (transactions, inquiries) => [
  ...transactions.slice(0, 4).map(
    (x) =>
      x.date +
      " " +
      x.time +
      " · " +
      x.name +
      " · " +
      ({
        confirmed: "예약 확정",
        cancelled: "예약 취소",
        completed: "이용 완료",
        no_show: "미방문",
      }[x.status] || x.status),
  ),
  ...inquiries
    .filter((x) => x.answer)
    .map((x) => x.type + " 답변 도착 · " + x.text.slice(0, 24)),
];

// In-app decision shown to the applicant. A rejected applicant has no active session.
export function decisionNotice(status, reason) {
  return {
    review: "사업자 승인 대기 중입니다.",
    active: "사업자 승인 완료",
    rejected: "사업자 신청 반려 · " + reason,
  }[status];
}
