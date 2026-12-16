import json, glob, re
pat = re.compile(r'(?:\b[A-Za-z0-9]\s+){5,}')
for f in sorted(glob.glob(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        for k in ('stem','answerText','explanation'):
            s = q.get(k) or ''
            for m in pat.finditer(s):
                print(q['id'], k, '|', m.group(0)[:80].replace('\n','\\n'))
