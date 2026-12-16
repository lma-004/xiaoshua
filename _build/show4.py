import json
for y, tid in [(2010, 'T2010-42'), (2012, 'T2012-42'), (2019, 'T2019-43'), (2009, 'T2009-42')]:
    d = json.load(open(rf'_build/out/{y}.json', encoding='utf-8'))
    for q in d['questions']:
        if q['id'] == tid:
            print('=====', tid)
            print(q['answerText'][:2600])
