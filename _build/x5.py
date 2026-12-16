s = open('raw/2021.md', encoding='utf-8').read()
i = s.find('41.【答案要点】')
j = s.find('43.【答案要点】')
print(s[i:j][:4000])
