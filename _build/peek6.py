import json, re
d = json.load(open(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题2020.json', encoding='utf-8'))
q = d['questions'][0]
print(repr(q['explanation'][:400]))
