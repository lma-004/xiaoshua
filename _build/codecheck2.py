import json, glob, re
rows = []
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    qs = d['questions'] if isinstance(d, dict) else d
    for q in qs:
        for k in ('stem', 'answerText', 'explanation'):
            t = q.get(k) or ''
            for m in re.finditer(r'```[^\n]*\n(.*?)```', t, re.S):
                block = m.group(1)
                for line in block.split('\n'):
                    if re.search(r'[一·]', line) or re.search(r'\*\s*=|[\u4e00-\u9fff][，；：（）]|(?<![a-zA-Z0-9_])[\u4e00-\u9fff]?[a-z]+\d*[\u4e00-\u9fff]', line):
                        rows.append((q['id'], k, line.strip()[:160]))
seen = set()
for r in rows:
    if r in seen: continue
    seen.add(r)
    print(r[0], '|', r[1], '|', r[2])
