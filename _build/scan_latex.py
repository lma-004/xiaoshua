import json, glob, re
pat = re.compile(r'\\[a-zA-Z]+|\\begin\{|\\end\{|\\mathrm|\\quad')
for f in sorted(glob.glob(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        for k in ('stem','answerText','explanation'):
            s = q.get(k) or ''
            if re.search(r'\\[a-zA-Z]{1,}|\\begin|\\end', s):
                print(q['id'], k, '|', re.findall(r'\\[a-zA-Z]{1,}|\\begin\{array\}|\\end\{array\}', s)[:8])
