"""Independent exact-source fixture, synthetic USD cents, equal-weight unchanged recurrences."""
from decimal import Decimal as D, getcontext
import json
getcontext().prec=60
levels=[[D(12500+150*s+2*i+((i*41+s*17+i*i*3)%89))/100 for i in range(100)] for s in range(11)]
rs=[sum((p[i]/p[i-1]-1 for p in levels),D(0))/11 for i in range(1,100)]
def var(r):
 m=sum(r)/len(r)
 return sum((x-m)**2 for x in r)/(len(r)-1)
e=var(rs[:21]);v=var(rs);g=v
for r in rs[21:]: e=D('.94')*e+D('.06')*r*r
for r in rs:g=D('.04')*v+D('.06')*r*r+D('.90')*g
print(json.dumps({'nature':'SYNTHETIC; integer-cent source polynomial specified in sector-scheduled.test.ts','assets':11,'observations':100,'returns':99,'EWMA':str((e*252).sqrt()*100),'GARCH':str((g*252).sqrt()*100)},indent=2))
