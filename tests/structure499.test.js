import test from "node:test";
import assert from "node:assert/strict";
import {importCycles} from "../scripts/check-imports.js";
test("서로 불러오는 파일이 없다",()=>{
  const {files,links,found}=importCycles();
  assert.ok(files>100&&links>300,"검사할 파일을 찾지 못했다");
  assert.deepEqual(found,[]);
});
