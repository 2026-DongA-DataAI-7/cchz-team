export function simulateRefund(payment){payment.refunded=payment.amount;payment.status='refunded_demo';return payment;}
