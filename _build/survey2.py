# -*- coding: utf-8 -*-
import re
from parse import load, cut_sections

for y in range(2009, 2022):
    t = load(y)
    _, _, ans = cut_sections(t)
    print(y, 'len(ans)=', len(ans),
          '解析x', len(re.findall(r'解析', ans)),
          '解答x', len(re.findall(r'解答', ans)),
          '答案要点x', len(re.findall(r'答案要点', ans)),
          '解答NUMx', len(re.findall(r'\n\s*#*\s*\d{2}\s*[.、．]\s*解答', ans)))
print()
print('--- 2009 答案段 900-2600 ---')
_, _, a9 = cut_sections(load(2009))
print(a9[900:2600])
