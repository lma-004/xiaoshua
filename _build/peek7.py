import json, re
def show(y, nid):
    d = json.load(open(rf'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题{y}.json', encoding='utf-8'))
    q = [x for x in d['questions'] if x['id'] == nid][0]
    print('=====', nid, q['type'])
    print('STEM:', repr(q['stem'][:600]))
    if q.get('options'):
        for i, o in enumerate(q['options']):
            print(' ', chr(65+i), repr(o[:120]))
    print()

show(2019, 'T2019-01')
show(2016, 'T2016-09')
show(2019, 'T2019-43')
