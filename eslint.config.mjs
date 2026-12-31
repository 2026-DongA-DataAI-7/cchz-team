// 실제 오류를 잡는 규칙만 둔다. 줄 모양은 검사하지 않는다.
// 실행: npm run lint (처음 한 번 eslint를 내려받는다. 앱 실행에는 필요 없다.)
const names = (list) => Object.fromEntries(list.split(/\s+/).filter(Boolean).map((k) => [k, "readonly"]));
const both = names(`console fetch URL URLSearchParams TextDecoder TextEncoder AbortController AbortSignal Response Request Headers
  setTimeout clearTimeout setInterval clearInterval setImmediate queueMicrotask performance structuredClone crypto globalThis Event CustomEvent atob btoa Blob FormData`);
const browser = names(`window document navigator location history localStorage sessionStorage React ReactDOM Image FileReader File
  IntersectionObserver ResizeObserver MutationObserver matchMedia getComputedStyle requestAnimationFrame cancelAnimationFrame
  addEventListener removeEventListener dispatchEvent scrollTo scrollY innerWidth innerHeight Intl createImageBitmap NodeFilter`);
const node = names("process Buffer __dirname");
const rules = Object.fromEntries(`no-undef no-dupe-keys no-dupe-args no-dupe-class-members no-dupe-else-if no-duplicate-case
  no-unreachable no-fallthrough no-const-assign no-class-assign no-func-assign no-import-assign no-redeclare no-self-assign
  no-self-compare no-cond-assign no-constant-binary-expression no-unsafe-finally no-unsafe-negation no-unsafe-optional-chaining
  no-async-promise-executor no-loss-of-precision no-sparse-arrays no-unmodified-loop-condition no-obj-calls
  no-shadow-restricted-names no-this-before-super constructor-super getter-return no-setter-return use-isnan valid-typeof
  no-invalid-regexp no-empty-pattern no-alert no-debugger no-eval no-implied-eval`.split(/\s+/).map((k) => [k, "error"]));
Object.assign(rules, {
  "no-unused-vars": ["error", { args: "none", caughtErrors: "none", ignoreRestSiblings: true }],
});
const options = (globals) => ({ ecmaVersion: 2025, sourceType: "module", globals });
export default [
  { ignores: ["dist/**", "node_modules/**", "apps/web/public/vendor/**", "apps/web/src/shared/qr/**"] },
  { files: ["apps/api/**/*.js", "scripts/**/*.js", "*.mjs"], languageOptions: options({ ...both, ...node }), rules },
  { files: ["apps/web/**/*.js", "apps/admin/**/*.js", "apps/partner/**/*.js", "shared/**/*.js"], languageOptions: options({ ...both, ...browser }), rules },
  { files: ["tests/**/*.js"], languageOptions: options({ ...both, ...browser, ...node }), rules },
  // 시연판에서는 DB를 만들거나 넣지 못하게 맨 앞에서 일부러 멈춘다.
  { files: ["scripts/import-final-csv.js", "scripts/prepare-empty.js"], rules: { "no-unreachable": "off" } },
];
