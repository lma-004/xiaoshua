import json
def show(y, n, field='stem', n_chars=400):
    d = json.load(open(rf'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题{y}.json', encoding='utf-8'))
    q = [x for x in d['questions'] if x['id'] == f'T{y}-{n:02d}'][0]
    print('=====', q['id'], field)
    print((q.get(field) or '')[:n_chars]); print()
for y, n, f in [(2012,13,'stem'), (2019,13,'stem'), (2020,14,'stem'), (2021,42,'answerText'), (2014,44,'stem'), (2009,45,'stem')]:
    show(y, n, f)
