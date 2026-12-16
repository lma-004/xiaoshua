import json, glob, re
rows = []
KW = re.compile(r'\b(int|for|while|return|if|else|char|float|void|struct|typedef)\b')
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    qs = d['questions'] if isinstance(d, dict) else d
    for q in qs:
        for k in ('stem', 'answerText', 'explanation'):
            t = q.get(k) or ''
            for m in re.finditer(r'```[^\n]*\n(.*?)```', t, re.S):
                for line in m.group(1).split('\n'):
                    code = line.split('//')[0]
                    kws = KW.findall(code)
                    semis = code.count(';')
                    if len(kws) >= 2 and semis < len(kws) - 1 and len(code) > 40:
                        rows.append((q['id'], k, line.strip()[:150]))
print(len(rows))
for r in rows:
    print(r[0], '|', r[1], '|', r[2])
