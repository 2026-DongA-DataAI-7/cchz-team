"""Prepare translation review records locally, without an inference endpoint."""
import argparse, hashlib, json
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('input')
parser.add_argument('output')
parser.add_argument('--limit',type=int,default=5)
args=parser.parse_args()
items=json.loads(Path(args.input).read_text(encoding='utf-8-sig'))
records=[]
for item in items[:args.limit]:
    text=item.get('description') or ''
    for language in ('en','ja'):
        records.append(dict(id=item['id'],language=language,source_hash=hashlib.sha256(text.encode()).hexdigest(),
                            original=text,description=None,status='translation_pending'))
Path(args.output).write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
