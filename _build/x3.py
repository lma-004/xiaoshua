s = open('raw/2020.md', encoding='utf-8').read()
import re
i = s.find('begin{array}{r l r l r l r}')
print(i)
print(s[i-600:i+1500])
