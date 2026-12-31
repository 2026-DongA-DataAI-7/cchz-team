import {fixtures,uiDemo} from '../../infrastructure/snapshot.js';
export const promotions=(fixtures||uiDemo)?(await import('../../../../../tests/fixtures/demo/promotion.js')).promotions:()=>[];
