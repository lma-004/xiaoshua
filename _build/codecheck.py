import json, glob, re
bad = []
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    qs = d['questions'] if isinstance(d, dict) else d
    for q in qs:
        for k in ('stem', 'answerText', 'explanation'):
            t = q.get(k) or ''
            for m in re.finditer(r'```[^\n]*\n(.*?)```', t, re.S):
                for line in m.group(1).split('\n'):
                    code = line.split('//')[0]
                    hit = None
                    for ch in '一·。：（）“”':
                        if ch in code:
                            hit = 'char:' + ch
                    if not hit and re.search(r'\b(int|for|while|return|unsigned|struct|void|char|float)[a-z]', code):
                        hit = 'glue'
                    if not hit and re.search(r'(?<![=<>!+\-*/%&|^])\*\s+=|=\s+=|<\s*=|>\s*=(?!=)', code):
                        hit = 'op'
                    if hit:
                        bad.append((q['id'], k, hit, line.strip()[:110]))
print(len(bad))
for b in bad:
    print(b[0], '|', b[1], '|', b[2], '|', b[3])
