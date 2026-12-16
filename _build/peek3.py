import json
d = json.load(open(r'C:\Users\28911\AppData\Roaming\408-Quiz\bank\真题2009.json', encoding='utf-8'))
for q in d['questions'][:6]:
    print(q['id'], q['type'], '| opts:', q['options'], '| imgs:', q['images'])
s = open(r'C:\Users\28911\Documents\408刷题\_build\raw\2009.md', encoding='utf-8').read()
i = s.find('下列二叉排序树中')
print('---- RAW ----')
print(s[i-60:i+500])
