import json, glob, os
for f in sorted(glob.glob(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题*.json')):
    d = json.load(open(f, encoding='utf-8'))
    for q in d['questions']:
        blob = (q.get('stem') or '') + (q.get('answerText') or '') + (q.get('explanation') or '')
        if '| --- |' in blob:
            where = 'stem' if '| --- |' in (q.get('stem') or '') else ('ans' if '| --- |' in (q.get('answerText') or '') else 'exp')
            print(q['id'], where, q['type'], len(blob))
