import re
s = open('raw/2020.md', encoding='utf-8').read()
i = s.find('存在安全序列 P2,P1,P3')
print(s[i-2000:i+200])
