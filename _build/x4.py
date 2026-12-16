s = open('raw/2020.md', encoding='utf-8').read()
i = s.find('26. 下列与进程调度有关')
j = s.find('# 27.')
print(s[i:j])
