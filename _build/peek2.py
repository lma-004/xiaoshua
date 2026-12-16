s = open(r'C:\Users\28911\Documents\408刷题\_build\raw\2009.md', encoding='utf-8').read()
i = s.find('结点结构为')
print(repr(s[i-40:i+240]))
