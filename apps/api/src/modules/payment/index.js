import {randomUUID} from 'node:crypto';
// No external gateway, no actual funds. Integer won only.
export function simulatePayment(amount){return {id:randomUUID(),amount,status:'paid_demo',refunded:0,method:'simulation'};}
