// Explicit illustrative promotion, never a paid campaign or an organic ranking adjustment.
export function promotions(ranked){const hit=ranked.find(i=>i.id==='demo-g2'&&i.matchPercent!==null&&i.matchPercent>=50);return hit?[{...hit,promotionLabel:'광고 예시',promotionDemo:true}]:[];}
