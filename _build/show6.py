import json
for y, tid, k in [(2011, 'T2011-47', 'stem'), (2015, 'T2015-45', 'stem'), (2021, 'T2021-28', 'stem'), (2021, 'T2021-45', 'stem')]:
    d = json.load(open(rf'_build/out/{y}.json', encoding='utf-8'))
    for q in d['questions']:
        if q['id'] == tid:
            print('=====', tid)
            print((q.get(k) or '')[:1800])
