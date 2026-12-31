import {bookableKinds} from "../../../../web/src/shared/categories.js";
import {fixtures,uiDemo} from "../../infrastructure/snapshot.js";
const sample=(fixtures||uiDemo)?await import("../../../../../tests/fixtures/demo/offers.js"):null;
export const demoOffer=p=>sample?.demoOffer(p)??null;
// 즐길거리는 시연 장소에만 남은 분류다.
export const eligibleOffer=p=>[...bookableKinds,"즐길거리"].includes(p.originalCategory||p.category);
