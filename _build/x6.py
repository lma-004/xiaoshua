s = open('raw/2009.md', encoding='utf-8').read()
i = s.find('45.')
j = s.find('46.')
seg = s[s.find('【答案要点】', i):][:2500]
print(repr(seg[:1800]))
