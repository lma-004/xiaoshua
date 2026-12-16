import json, glob, re

def tables(text):
    lines = text.split('\n')
    i = 0
    out = []
    while i < len(lines):
        if lines[i].strip().startswith('|'):
            j = i
            grp = []
            while j < len(lines) and lines[j].strip().startswith('|'):
                grp.append(lines[j].strip())
                j += 1
            out.append(grp)
            i = j
        else:
            i += 1
    return out

bad = []
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    qs = d['questions'] if isinstance(d, dict) else d
    for q in qs:
        for k in ('stem', 'answerText', 'explanation'):
            t = q.get(k) or ''
            if '`' in t:
                t = re.sub(r'```.*?```', '', t, flags=re.S)
            for grp in tables(t):
                cnts = [g.count('|') for g in grp]
                has_sep = any(re.fullmatch(r'\|[\s\-:|]+\|', g) for g in grp)
                if len(grp) < 2 or not has_sep or len(set(cnts)) > 1:
                    bad.append((q['id'], k, len(grp), cnts[:6], has_sep, grp[0][:70]))
print(len(bad))
for b in bad:
    print(b)
