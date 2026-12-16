import json
d = json.load(open(r'_build/out/2014.json', encoding='utf-8'))
for q in d['questions']:
    if q['id'] == 'T2014-41':
        print(q['answerText'][1500:4200])
d = json.load(open(r'_build/out/2015.json', encoding='utf-8'))
for q in d['questions']:
    if q['id'] == 'T2015-41':
        print('=====2015-41')
        print(q['answerText'])
