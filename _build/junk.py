import json, glob, re
n = 0
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        for k in ('stem', 'answerText', 'explanation'):
            t = q.get(k) or ''
            for m in re.finditer(r'```[^\n]*\n(.*?)```', t, re.S):
                for line in m.group(1).split('\n'):
                    if re.fullmatch(r'\s*[\d\-]{1,3}\s*', line):
                        print(q['id'], k, repr(line))
                        n += 1
print('count', n)
