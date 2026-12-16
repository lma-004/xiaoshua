# -*- coding: utf-8 -*-
import json, os, re, glob
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
OK = '\u2714'
bad = []
tot = 0
for f in sorted(glob.glob(os.path.join(OUT, '*.json'))):
    d = json.load(open(f, encoding='utf-8'))
    y = d['year']
    for q in d['questions']:
        tot += 1
        if q['type'] == 'single':
            if len(q.get('options', [])) != 4:
                bad.append((y, q['id'], 'options!=4'))
            if not re.fullmatch(r'[A-D]{1,4}', q.get('answer', '') or ''):
                bad.append((y, q['id'], 'answer=' + repr(q.get('answer'))))
            for o in q['options']:
                if not o.strip():
                    bad.append((y, q['id'], 'empty option'))
        else:
            if len(q.get('answerText', '')) < 50:
                bad.append((y, q['id'], 'essay answer short %d' % len(q.get('answerText', ''))))
        if '[[img:' in q['stem']:
            bad.append((y, q['id'], 'marker left in stem'))
        if not q['stem'].strip():
            bad.append((y, q['id'], 'empty stem'))
print('题数', tot)
print('问题', len(bad))
for b in bad:
    print('  ', b)

# 抽样打印
d = json.load(open(os.path.join(OUT, '2016.json'), encoding='utf-8'))
q = [x for x in d['questions'] if x['id'] == 'T2016-14'][0]
print('\n2016-14:', q['options'], q['answer'])
d = json.load(open(os.path.join(OUT, '2021.json'), encoding='utf-8'))
q = d['questions'][0]
print('2021-01:', json.dumps(q, ensure_ascii=False)[:600])
