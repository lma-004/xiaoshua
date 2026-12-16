import json, glob
want = ['T2016-43','T2017-44','T2021-42','T2019-45','T2019-44','T2018-41','T2013-41','T2010-42','T2012-42','T2015-41']
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        if q['id'] in want:
            print('=====', q['id'])
            print((q.get('stem') or '')[:1200])
