import re
pat = re.compile(r'(?:\b[A-Za-z](?: [A-Za-z]){3,})')
for y in ('2012','2019','2020','2021'):
    s = open(f'raw/{y}.md', encoding='utf-8').read()
    print('##########', y)
    for m in pat.finditer(s):
        a = max(0, m.start()-160); b = min(len(s), m.end()+160)
        print('---'); print(s[a:b].replace('\n','\\n'))
