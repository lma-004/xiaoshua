import json, glob, re
for f in sorted(glob.glob(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        for k in ('stem','answerText','explanation','options'):
            v = q.get(k)
            vals = v if isinstance(v, list) else [v or '']
            for s in vals:
                for m in re.finditer(r'.{0,25}[\{\}].{0,25}', s):
                    seg = m.group(0)
                    if re.search(r'[^\{\}\s]{0,2}[\{\}][^\{\}\s]{0,2}$', seg) and '{' in seg and '{' in seg.replace('{','',1):
                        pass
                    print(q['id'], k, '|', seg.replace('\n','\\n'))
