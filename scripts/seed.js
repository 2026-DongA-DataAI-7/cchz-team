// Keep the legacy entry point read-only. Verify the projection before the dry run.
import {readFileSync} from "node:fs";
if(process.argv.length!==2)throw Error("Use import-final-csv.js for explicit test imports");
const {content}=JSON.parse(readFileSync(new URL("../data/processed/rows.json",import.meta.url)));
for(const {original_category,subcategory,region_text} of content){
  if(!original_category || [subcategory,region_text].includes(undefined))throw Error("Invalid projection");
}
await import("./import-final-csv.js");
