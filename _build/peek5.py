import json
for y, n in [(2009, 4), (2010, 3), (2017, 8)]:
    d = json.load(open(rf'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题{y}.json', encoding='utf-8'))
    q = [x for x in d['questions'] if x['id'] == f'T{y}-{n:02d}'][0]
    print(q['id'], '|', q['stem'][:40], '|', q['answer'], '|', len(q['options']), 'opts,', len(q['images']), 'imgs')
    for i, o in enumerate(q['options']):
        print('   ', chr(65+i), o[:80])
