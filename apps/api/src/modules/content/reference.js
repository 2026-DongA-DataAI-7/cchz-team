import {fixtures,uiDemo} from '../../infrastructure/snapshot.js';
export const illustrate=(fixtures||uiDemo)?(await import('../../../../../tests/fixtures/demo/reference.js')).illustrate:p=>p;
