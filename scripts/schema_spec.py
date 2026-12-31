"""Validate the current hand-maintained spec. Do not overwrite reviewed text."""
from pathlib import Path
import re
base=Path(__file__).resolve().parents[1]/'database'
sql=(base/'nadeuri_v5.0.0_schema.sql').read_text(encoding='utf-8')
spec=(base/'nadeuri_v5.0.0_table_spec.md').read_text(encoding='utf-8')
tables=dict(re.findall(r'^CREATE TABLE `(\w+)` \((.*?)^\) ENGINE',sql,re.M|re.S))
for name,ddl in tables.items():
    body=spec.split(' · `'+name+'`\n',1)[1].split('\n## ',1)[0]
    fields=re.findall(r'^  `(\w+)` ',ddl,re.M)
    if fields!=re.findall(r'^\|`(\w+)`\|',body,re.M):
        raise ValueError(name)
print(len(tables),'tables',len(re.findall(r'^  `\w+` ',sql,re.M)),'columns verified')
