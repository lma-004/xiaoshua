import json
for y, tid in [(2017, 'T2017-14'), (2021, 'T2021-42')]:
    d = json.load(open(rf'_build/out/{y}.json', encoding='utf-8'))
    for q in d['questions']:
        if q['id'] == tid:
            print('=====', tid, 'STEM')
            print((q.get('stem') or '')[:800])
            print('----- ANSWER')
            print((q.get('answerText') or q.get('explanation') or '')[:1500])
