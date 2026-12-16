# -*- coding: utf-8 -*-
import re
from parse import load

pats = {
    '【解析】': r'【\s*解析\s*】',
    '【答案】': r'【\s*答\s*案\s*】',
    '【答案】变体': r'【\s*】',
    '解答：': r'\n\s*#*\s*解答\s*[:：]',
    '参考答案标题': r'参考答案',
    '答案要点': r'答案要点',
    '“答案：”': r'答\s*案\s*[:：]',
}
print('year  ' + '  '.join(pats.keys()))
for y in range(2009, 2022):
    t = load(y)
    print(f'{y}  ' + '  '.join(f'{len(re.findall(p, t)):>4}' for p in pats.values()))
