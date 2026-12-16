import json
d = json.load(open(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题2009.json', encoding='utf-8'))
q = [x for x in d['questions'] if x['id'] == 'T2009-45'][0]
print(repr(q['answerText'][:1500]))
