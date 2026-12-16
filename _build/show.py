import json, glob, re
targets = {'T2009-42','T2009-45','T2011-44','T2013-41','T2014-41','T2014-47','T2019-41','T2017-41','T2017-46','T2016-43','T2017-42','T2016-09','T2021-42','T2018-41','T2019-43'}
for f in sorted(glob.glob(r'_build/out/*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        if q['id'] not in targets:
            continue
        for k in ('stem', 'answerText'):
            t = q.get(k) or ''
            if '```' not in t:
                continue
            print('=====', q['id'], k)
            print(t[:1600])
