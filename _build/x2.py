s = open('raw/2020.md', encoding='utf-8').read()
i = s.find('Need')
print(s[i-1200:i+600])
