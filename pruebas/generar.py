# Genera los Excel ficticios y, a la vez, el resultado correcto de cada uno (calculado aquí, sin usar el lector de la web).
import os; os.chdir(os.path.dirname(os.path.abspath(__file__))); os.makedirs("xlsx",exist_ok=True)
import json, random, datetime as dt, hashlib, copy
from openpyxl import Workbook
from openpyxl.utils.datetime import CALENDAR_MAC_1904
PARS=[4,5,3,4,4,3,5,4,4,4,3,5,4,4,3,4,5,4]
def mk(seed,date,ev,rnd,typ="Torneo",pars=PARS):
    R=random.Random(seed); hs=[]
    for i,p in enumerate(pars):
        g=R.random()<.64; pt=R.choices([1,2,3],[.24,.68,.08])[0] if g else R.choices([1,2],[.5,.5])[0]
        pen=1 if R.random()<.05 else 0
        sc=(p-2 if g else p-1)+pt+(pen if not g else 0); pen=pen if not g else 0
        hs.append(dict(h=i+1,par=p,sc=sc,gir=g,fw=None if p==3 else R.random()<.68,putts=pt,pen=pen))
    return dict(date=date,event=ev,rnd=rnd,type=typ,holes=hs)
D=dt.date
A=[mk(1,D(2026,10,5),"Torneo Ficticio Norte",1),mk(2,D(2026,10,6),"Torneo Ficticio Norte",2),mk(3,D(2026,10,18),"Copa Inventada Sur",1)]
B=A+[mk(4,D(2026,10,19),"Copa Inventada Sur",2),mk(5,D(2026,11,14),"Trofeo Imaginario",1),mk(6,D(2026,11,15),"Trofeo Imaginario",2)]
def tot(r):
    h=r["holes"]; f=lambda k:sum(k(x) for x in h); d=lambda x:x["sc"]-x["par"]
    return dict(score=f(lambda x:x["sc"]),par=f(lambda x:x["par"]),gir=f(lambda x:x["gir"]),fw=f(lambda x:bool(x["fw"])),fwN=f(lambda x:x["par"]>3),putts=f(lambda x:x["putts"]),
      threep=f(lambda x:x["putts"]>=3),pen=f(lambda x:x["pen"]),bir=f(lambda x:d(x)==-1),eag=f(lambda x:d(x)<=-2),bog=f(lambda x:d(x)==1),dbl=f(lambda x:d(x)==2),tri=f(lambda x:d(x)>=3),
      so=f(lambda x:not x["gir"]),sk=f(lambda x:(not x["gir"]) and d(x)<=0))
def met(rs,drop=()):
    T=[tot(r) for r in rs]; n=len(T); S=lambda k:sum(t[k] for t in T); a=lambda p:[h["sc"] for r in rs for h in r["holes"] if h["par"]==p]
    m=dict(n=n,score=S("score")/n,tp=(S("score")-S("par"))/n,gir=100*S("gir")/(18*n),fir=100*S("fw")/S("fwN"),scr=100*S("sk")/S("so"),putts=S("putts")/n,threep=S("threep")/n,pen=S("pen")/n,
      birdies=(S("bir")+S("eag"))/n,bogeys=S("bog")/n,dbl=(S("dbl")+S("tri"))/n,par3=sum(a(3))/len(a(3)),par4=sum(a(4))/len(a(4)),par5=sum(a(5))/len(a(5)))
    for k in drop: m[k]=None
    return m
def rr(rs,**kw):
    o=[]
    for r in rs:
        t=tot(r); x=dict(date=r["date"].isoformat(),event=r["event"],rnd=r["rnd"],type=r["type"],score=t["score"],par=t["par"],tp=t["score"]-t["par"],nHoles=18); x.update(kw); o.append(x)
    return o
HH=["Fecha","Torneo","Vuelta","Tipo","Hoyo","Par","Golpes","Calle","GIR","Putts","Penalidad"]
sn=lambda b:None if b is None else ("Sí" if b else "No")
def hrow(r,x): return [r["date"],r["event"],r["rnd"],r["type"],x["h"],x["par"],x["sc"],sn(x["fw"]),sn(x["gir"]),x["putts"],x["pen"]]
def hrows(rs): return [hrow(r,x) for r in rs for x in r["holes"]]
CASES=[]
def save(id,title,sheets,exp,file=None,wbf=None,**kw):
    wb=Workbook(); wb.remove(wb.active)
    for n,rows in sheets:
        ws=wb.create_sheet(n)
        for r in rows: ws.append(r)
        for row in ws.iter_rows():
            for c in row:
                if isinstance(c.value,(dt.date,dt.datetime)): c.number_format="dd/mm/yyyy"
    if wbf: wbf(wb)
    fn=file or f"{id} - Lucía Prueba Sánchez.xlsx"; wb.save("xlsx/"+fn); CASES.append(dict(id=id,title=title,file=fn,exp=exp,**kw))
ok=lambda rs,drop=(),**kw:dict(accept=True,rounds=rr(rs,**kw),m=met(rs,drop))
# --- hoyo a hoyo
save("C01","Control: Excel correcto, una fila por hoyo",[("Hoyos",[HH]+hrows(A))],ok(A))
ix=[9,5,8,1,6,0,10,4,3,7,2]
save("C02","Columnas en otro orden",[("Hoyos",[[r[i] for i in ix] for r in [HH]+hrows(A)])],ok(A))
save("C03","Columnas con nombres en inglés",[("Hole by hole",[["Date","Tournament","Round No","Type","Hole #","Par","Strokes","Fairway Hit","Greens in regulation","Putts","Penalty"]]+hrows(A))],ok(A))
save("C04","Columnas con nombres poco habituales",[("Datos",[["Día","Prueba","Nº vuelta","Clase","Nº","Par del hoyo","Golpes dados","Calle cogida","Green cogido","Patadas","Multas"]]+hrows(A))],ok(A),warn="hoyo|column|torneo|putt",blankOk=True)
def mg(wb):
    ws=wb["Hoyos"]
    for c in range(1,5):
        for k in range(len(A)): ws.merge_cells(start_row=2+18*k,end_row=19+18*k,start_column=c,end_column=c)
save("C05","Celdas combinadas en fecha, torneo, vuelta y tipo",[("Hoyos",[HH]+hrows(A))],ok(A),wbf=mg)
save("C06","Varias hojas: un torneo en cada pestaña",[("Hoyos Norte",[HH]+hrows(A[:2])),("Hoyos Sur",[HH]+hrows(A[2:]))],ok(A),warn="Sur|otra (hoja|pesta)|m[aá]s de una (hoja|pesta)")
rows=hrows(A); rows=rows[:7]+[[None]*11]+rows[7:18]+[[None]*11]*3+rows[18:]+rows[18:36]
save("C07","Filas vacías y una vuelta entera duplicada",[("Hoyos",[HH]+rows)],ok(A),warn="duplicad|repetid|dos veces")
rows=hrows(A); rows=rows[:5]+[rows[4]]+rows[5:]
save("C08","Un hoyo repetido dentro de una vuelta",[("Hoyos",[HH]+rows)],ok(A),warn="repetid|duplicad")
S13=[dict(r,holes=r["holes"][9:]+r["holes"][:9]) if i==1 else r for i,r in enumerate(A)]
save("C09","Salida por el hoyo 10 en una vuelta",[("Hoyos",[HH]+hrows(S13))],ok(A))
D7=["05/10/2026","2026-10-06","18 oct 2026"]
rows=[[D7[i//18]]+r[1:] for i,r in enumerate(hrows(A))]
save("C10","Fechas en formatos distintos dentro del mismo archivo (texto)",[("Hoyos",[HH]+rows)],ok(A))
rows=[["%02d/%02d/%d"%(r[0].month,r[0].day,r[0].year)]+r[1:] for r in hrows(A)]
save("C11","Fechas a la americana en texto (mes/día/año)",[("Hole by hole",[["Date","Tournament","Round No","Type","Hole","Par","Score","Fairway","GIR","Putts","Penalty"]]+rows)],ok(A),warn="fecha")
def a4(wb): wb.epoch=CALENDAR_MAC_1904
save("C12","Libro con fechas en el sistema 1904 (Excel de Mac antiguo)",[("Hoyos",[HH]+hrows(A))],ok(A),wbf=a4)
# incompletos
rows=hrows(A)
for i in (2,9,20,27,40): rows[i][9]=None
for i in (4,23): rows[i][8]=None
m=met(A,("putts","threep","gir","scr"))
save("C13","Incompleto: faltan putts en cinco hoyos y green en dos; sin columna de penalidad",[("Hoyos",[HH[:10]]+[r[:10] for r in rows])],dict(accept=True,rounds=rr(A),m=dict(m,pen=None)),warn="putt|green|falta|incomplet",free=["gir","scr"])
rows=hrows(A); rows[3][9]=22; rows[21][9]=9
save("C14","Error de tecleo: 22 putts en un hoyo y 9 en otro",[("Hoyos",[HH]+rows)],dict(accept=True,rounds=rr(A),m=dict(met(A),putts=None,threep=None)),warn="putt")
inv=lambda b:None if b is None else ("No" if b else "Sí")
rows=[r[:7]+[inv(x["fw"]),inv(x["gir"])]+r[9:] for r,x in zip(hrows(A),[x for r in A for x in r["holes"]])]
save("C15","Columnas al revés: «Calle fallada» y «Green fallado»",[("Hoyos",[HH[:7]+["Calle fallada","Green fallado"]+HH[9:]]+rows)],ok(A),warn="calle|green",blankOk=True)
O=[mk(21,D(2026,10,5),"Torneo Ficticio Norte",1),mk(22,D(2026,10,6),"Torneo Ficticio Norte",2)]
rows=[["Lucía Prueba Sánchez"]+r for r in hrows(A)]+[["Marta Prueba Jiménez"]+r for r in hrows(O)]
save("C16","Dos jugadoras en el mismo Excel (columna «Jugadora»)",[("Hoyos",[["Jugadora"]+HH]+rows)],ok(A),warn="jugadora",file="C16 - Estadísticas equipo Lucía Prueba Sánchez.xlsx")
H2=[mk(31,D(2026,10,5),"Torneo Ficticio Norte",1)]
def hid(wb): wb["Hoyos antiguos"].sheet_state="hidden"
save("C17","Pestaña oculta con datos antiguos",[("Hoyos antiguos",[HH]+hrows(H2)),("Hoyos",[HH]+hrows(A))],ok(A),wbf=hid,warn="oculta")
def fx(wb):
    ws=wb["Hoyos"]
    for r in range(2,56): ws.cell(r,7).value=f"=F{r}+{hrows(A)[r-2][6]-hrows(A)[r-2][5]}"
save("C18","Golpes con fórmulas que el programa guardó sin resultado",[("Hoyos",[HH]+hrows(A))],dict(accept=False),wbf=fx,warn="f[oó]rmula|valor|v[aá]lid")
rows=[r[:3]+r[4:] for r in hrows(A)]
P=[dict(r,type=None) for r in A]
save("C19","El Excel no dice si es torneo o entrenamiento",[("Hoyos",[HH[:3]+HH[4:]]+rows)],dict(accept=True,rounds=rr(P),m=met(A)),warn="torneo o|tipo")
def rows15(): return [["Club Ficticio de Golf"]]+[["Informe interno %d"%i,"texto"] for i in range(13)]+[HH]+hrows(A)
save("C20","La tabla empieza en la fila 15, debajo de un membrete",[("Hoyos",rows15())],ok(A))
S2=[dict(A[0],holes=copy.deepcopy(A[0]["holes"]),event="Entrenamiento",rnd=None,type="Práctica"),dict(mk(1,D(2026,10,5),"Entrenamiento",None,"Práctica"))]
h=S2[1]["holes"]  # misma suma, hoyos distintos
i=[k for k in range(18) if h[k]["sc"]>h[k]["par"]][0]; j=[k for k in range(18) if h[k]["sc"]==h[k]["par"] and h[k]["gir"]][0]; h[i]["sc"]-=1; h[i]["putts"]=max(1,h[i]["putts"]-1); h[j]["sc"]+=1; h[j]["putts"]+=1
save("C21","Dos vueltas distintas el mismo día con el mismo resultado",[("Hoyos",[HH]+hrows(S2))],dict(accept=True,rounds=rr(S2),m=met(S2),panelN=2))
# --- una fila por vuelta
RH=["Fecha","Torneo","Tipo","Golpes","Par","GIR","Calles","Putts","3-putts","Birdies","Eagles","Bogeys","Dobles","Triples"]
def rrow(r):
    t=tot(r); return [r["date"],r["event"],r["type"],t["score"],t["par"],t["gir"],t["fw"],t["putts"],t["threep"],t["bir"],t["eag"],t["bog"],t["dbl"],t["tri"]]
NR=("scr","pen","par3","par4","par5")
RW=[rrow(r) for r in B]
save("C22","Control: una fila por vuelta",[("Vueltas",[RH]+RW)],dict(accept=True,rounds=rr(B),m=met(B,NR+("fir",))),warn="calles|salidas")
rw=copy.deepcopy(RW)
RP=RH[:5]+["GIR %","Calles %"]+RH[7:]
for r,x in zip(rw,B): t=tot(x); r[5]=("%.1f%%"%(100*t["gir"]/18)).replace(".",","); r[6]="%.1f %%"%(100*t["fw"]/14)
save("C23","Porcentajes como texto, con coma y con punto («66,7%», «71.4 %»)",[("Vueltas",[RP]+rw)],dict(accept=True,rounds=rr(B),m=met(B,NR)))
rw2=copy.deepcopy(RW)
for r,x in zip(rw2,B): t=tot(x); r[5]=t["gir"]/18; r[6]=t["fw"]/14
def pc(wb):
    ws=wb["Vueltas"]
    for r in range(2,8):
        for c in (6,7): ws.cell(r,c).number_format="0.0%"
save("C24","Porcentajes de Excel (celda 66,7%) con cabecera «GIR» y «Calles»",[("Vueltas",[RH]+rw2)],dict(accept=True,rounds=rr(B),m=met(B,NR)),wbf=pc)
SG=[(-0.85,1.25),(0.4,-0.35),(-1.2,0.15),(2.05,0.9),(-0.1,-1.45),(0.65,0.3)]
rw=[r+[("%+.2f"%a).replace(".",","),"%.2f"%b] for r,(a,b) in zip(copy.deepcopy(RW),SG)]
for r in rw: r[3]=str(r[3])+",0"; r[7]=str(r[7])+".0"
save("C25","Comas y puntos decimales mezclados en texto, con signo",[("Vueltas",[RH+["SG Total","SG Putting"]]+rw)],dict(accept=True,rounds=rr(B),m=dict(met(B,NR+("fir",)),sgtot=sum(a for a,_ in SG)/6,sgputt=sum(b for _,b in SG)/6)),warn="calles|salidas")
rw=[r[:5]+["%d/18"%r[5],"%d/14"%r[6]]+r[7:] for r in copy.deepcopy(RW)]
save("C26","Aciertos como fracción de texto («12/18», «9/14»)",[("Vueltas",[RH]+rw)],dict(accept=True,rounds=rr(B),m=met(B,NR)),warn="GIR|green|calle",blankOk=True)
rw=[r+[tot(x)["sk"]] for r,x in zip(copy.deepcopy(RW),B)]
save("C27","Scrambling como recuento (3, 4, 5…) y no como porcentaje",[("Vueltas",[RH+["Up and down"]]+rw)],dict(accept=True,rounds=rr(B),m=met(B,("pen","par3","par4","par5","fir"))),warn="scrambling|up and down|recupera",free=["fir"],blankOk=True)
rw=[r[:4]+r[5:] for r in copy.deepcopy(RW)]
for r in rw: pass
E=dict(accept=True,rounds=rr(B,par=None,tp=None),m=met(B,NR+("tp","fir")))
P71=PARS[:]; P71[1]=4
B71=[mk(40+i,r["date"],r["event"],r["rnd"],pars=P71) for i,r in enumerate(B)]
rw=[(lambda q:q[:4]+q[5:9])(rrow(r)) for r in B71]
save("C28","Una fila por vuelta, sin la columna «Par» (el campo real es par 71)",[("Vueltas",[RH[:4]+RH[5:9]]+rw)],dict(accept=True,rounds=rr(B71,par=None,tp=None),m=dict(met(B71,NR+("tp","fir","birdies","bogeys","dbl")))),warn="par")
save("C29","Igual que C28, pero la web tiene ese torneo en el calendario con par 72",[("Vueltas",[RH[:4]+RH[5:9]]+rw)],dict(accept=True,rounds=rr(B71,par=None,tp=None),m=dict(met(B71,NR+("tp","fir","birdies","bogeys","dbl")))),warn="\\bpar\\b",calendar=[dict(n="Torneo Ficticio Norte",a="2026-10-05",b="2026-10-06",par=72),dict(n="Copa Inventada Sur",a="2026-10-18",b="2026-10-19",par=72),dict(n="Trofeo Imaginario",a="2026-11-14",b="2026-11-15",par=72)])
N9=[dict(r,holes=r["holes"][:9]) for r in B[4:]]
rw=copy.deepcopy(RW[:4])+[rrow(r) for r in N9]
e=dict(accept=True,rounds=rr(B[:4])+[dict(x,nHoles=9) for x in rr(N9)],m=met(B[:4],NR+("fir","gir")))
save("C30","Dos vueltas de 9 hoyos sin columna que lo diga (par 36)",[("Vueltas",[RH]+rw)],e,warn="9 hoyos",free=["gir","putts","threep","fir"])
rw=[r[:13] for r in copy.deepcopy(RW)]; Z=B[0]["holes"]
t=[tot(r) for r in B]
rw[2][3]+=3; X=copy.deepcopy(B); 
e=dict(accept=True,rounds=[dict(x,score=x["score"]+(3 if i==2 else 0),tp=x["tp"]+(3 if i==2 else 0)) for i,x in enumerate(rr(B))])
m=met(B,NR+("fir","dbl")); m["score"]+=.5; m["tp"]+=.5; e["m"]=m
save("C31","Los birdies, bogeys y dobles no explican el resultado de una vuelta",[("Vueltas",[RH[:13]]+rw)],e,warn="no (suman|cuadran|explican)")
P5=[4,5,3,4,3,3,5,4,4,4,3,5,4,4,3,4,5,4]
B5=[mk(60+i,r["date"],r["event"],r["rnd"],pars=P5) for i,r in enumerate(B)]
save("C37","Calles en recuento en un campo con cinco pares 3 (13 calles, no 14)",[("Vueltas",[RH]+[rrow(r) for r in B5])],dict(accept=True,rounds=rr(B5),m=met(B5,NR)),warn="calles|salidas",blankOk=True)
# --- no son de golf
save("C32","No es de golf: presupuesto",[("Presupuesto",[["Concepto","Enero","Febrero","Marzo"],["Alquiler",900,900,900],["Luz",61.2,58.4,70.1],["Comida",310,295,330],["Transporte",55,60,57]])],dict(accept=False),file="C32 - presupuesto.xlsx")
rw=[[D(2026,9,1)+dt.timedelta(days=5*i),"Proveedor %s"%"ABCDEFGHIJ"[i],v] for i,v in enumerate([78,64,91,83,59,72,88,66,95,70])]
save("C33","No es de golf: lista de facturas con fecha e importe",[("Facturas",[["Fecha factura","Proveedor","Importe"]]+rw)],dict(accept=False),file="C33 - facturas.xlsx")
rw=[[D(2026,9,1)+dt.timedelta(days=i),v,120+i] for i,v in enumerate([61,63,60,66,58,64,62,59,65,60,57,61])]
save("C34","No es de golf: pulsaciones de un reloj deportivo",[("Reposo",[["Date","Resting HR","Steps x100"]]+rw)],dict(accept=False),file="C34 - reloj.xlsx")
# estructura reutilizada
odd=["Cuándo","Dónde","V","K","Nº","Par del hoyo","Bruto total","Largo","Alto","Patadas","Multas"]
save("C35","Formato ya corregido a mano otra vez; ahora con una columna vacía de más",[("Datos",[[None]+odd]+[[None]+r for r in hrows(A)])],ok(A),
  knownMaps=[dict(kind="holes",sheet="Datos",head=0,manual=True,sig="datos|"+"¦".join(["cuando","donde","v","k","nº","par del hoyo","bruto total","largo","alto","patadas","multas"]),cols=dict(date=0,event=1,round=2,type=3,hole=4,par=5,score=6,fw=7,gir=8,putts=9,pen=10))],warn="column",blankOk=True)
PR=[dict(mk(51,D(2026,10,4),None,None,"Práctica"))]
rows=[[r[0],r[3]]+r[4:] for r in hrows(PR+[dict(a,event=None,rnd=None) for a in A[:2]])]
save("C36","Entrenamiento el día antes de un torneo, sin nombre de torneo en el Excel",[("Hoyos",[["Fecha","Tipo"]+HH[4:]]+rows)],dict(accept=True,rounds=[dict(x,event=None,rnd=None) for x in rr(PR)+rr(A[:2])],m=met(PR+A[:2])),calendar=[dict(n="Torneo Ficticio Norte",a="2026-10-05",b="2026-10-06",par=72)])
# nombres (se prueban en la pantalla)
save("N1","Nombre sin tildes en el título y el archivo",[("Hoyos",[HH]+hrows(A)),("Resumen",[["LUCIA PRUEBA SANCHEZ - Otoño 2026"]])],dict(accept=True,rounds=rr(A),m=met(A)),file="N1 - lucia_prueba_sanchez.xlsx",name="ok")
save("N2","Excel de otra jugadora con nombre parecido (Lucía Prueba Santos)",[("Hoyos",[HH]+hrows(A)),("Resumen",[["Lucía Prueba Santos - Otoño 2026"]])],dict(accept=True,rounds=rr(A),m=met(A)),file="N2 - Lucía Prueba Santos.xlsx",name="aviso")
save("N3","Excel de otra jugadora de nombre claramente distinto (Carla Ejemplo Ruiz)",[("Hoyos",[HH]+hrows(A)),("Resumen",[["Carla Ejemplo Ruiz - Otoño 2026"]])],dict(accept=True,rounds=rr(A),m=met(A)),file="N3 - Carla Ejemplo Ruiz.xlsx",name="aviso")
save("N4","Nombre de otra jugadora solo dentro de los datos, no en el título",[("Hoyos",[["Jugadora"]+HH]+[["Carla Ejemplo Ruiz"]+r for r in hrows(A)])],dict(accept=True,rounds=rr(A),m=met(A)),file="N4 - estadisticas otoño.xlsx",name="aviso")
c2=copy.deepcopy(A); c2[1]["holes"][3]["sc"]+=1
save("P1","Excel corregido de C01 (un golpe más en una vuelta), subido después",[("Hoyos",[HH]+hrows(c2))],dict(accept=True,rounds=rr(c2),m=met(c2)))
# --- casos añadidos en la fase 2 (variantes y fallos nuevos encontrados al corregir)
KN=dict(kind="holes",sheet="Datos",head=0,manual=True,sig="datos|"+"¦".join(["cuando","donde","v","k","nº","par del hoyo","bruto total","largo","alto","patadas","multas"]),cols=dict(date=0,event=1,round=2,type=3,hole=4,par=5,score=6,fw=7,gir=8,putts=9,pen=10))
KN2=dict(KN,names=dict(date="cuando",event="donde",round="v",type="k",hole="nº",par="par del hoyo",score="bruto total",fw="largo",gir="alto",putts="patadas",pen="multas"))
ins=lambda r:r[:7]+[None]+r[7:]
save("F01","Formato corregido a mano (guardado antiguo) con una columna vacía en medio",[("Datos",[ins(r) for r in [odd]+hrows(A)])],ok(A),knownMaps=[KN],warn="column",blankOk=True)
save("F02","Formato corregido a mano (guardado nuevo) con una columna vacía en medio",[("Datos",[ins(r) for r in [odd]+hrows(A)])],ok(A),knownMaps=[KN2])
rows=[r[:7]+["Izq" if (x["fw"] is False) else None]+r[8:] for r,x in zip(hrows(A),[x for r in A for x in r["holes"]])]
save("F03","«Calle fallada» solo con la dirección (Izq) y vacía cuando acierta",[("Hoyos",[HH[:7]+["Calle fallada"]+HH[8:]]+rows)],dict(accept=True,rounds=rr(A),m=met(A,("fir",))),warn="calle",strictNull=["fir"])
rw=copy.deepcopy(RW); rw[1][5]=21; B2=[b for i,b in enumerate(B) if i!=1]
save("F04","Un GIR mal tecleado (21) en una sola vuelta",[("Vueltas",[RH]+rw)],dict(accept=True,rounds=rr(B),m=dict(met(B,NR+("fir",)),gir=met(B2)["gir"])),warn="greenes")
rw=copy.deepcopy(RW); rw[1][3]=172
save("F05","172 golpes en una vuelta",[("Vueltas",[RH]+rw)],dict(accept=True,rounds=rr(B2),m=met(B2,NR+("fir",))),warn="imposible")
save("F06","Fila de vuelta duplicada en una tabla por vuelta",[("Vueltas",[RH]+RW+[RW[1]])],dict(accept=True,rounds=rr(B),m=met(B,NR+("fir",))),warn="duplicad")
save("F07","Hoja por vuelta con la misma fecha y otro resultado (88 golpes, 39 putts)",[("Hoyos",[HH[:9]]+[r[:9] for r in hrows(A)]),("Rounds",[["Date","Course","Score","Putts","3 putts"],[A[0]["date"],"Otro campo",88,39,5],[A[1]["date"],"Norte",74,28,0],[A[2]["date"],"Sur",75,31,1]])],dict(accept=True,rounds=rr(A),m=met(A,("putts","threep","pen"))),warn="otro resultado")
N2=[dict(A[0],event="Torneo Alfa",rnd=1),dict(A[1],event="Torneo Beta",rnd=2,date=D(2026,10,7))]
save("F08","Dos torneos distintos en días seguidos con la misma primera palabra",[("Hoyos",[HH]+hrows(N2))],ok(N2))
rows=[["%02d/%02d/2026"%(m,d)]+r[1:] for (m,d),k in zip([(5,10),(6,10),(7,10)],range(3)) for r in hrows([A[k]])]
AM=rr(A); [x.update(date=None) for x in AM]
save("F09","Fechas que se pueden leer de dos formas, en un Excel en inglés",[("Hole by hole",[["Date","Tournament","Round No","Type","Hole","Par","Score","Fairway","GIR","Putts","Penalty"]]+rows)],dict(accept=True,rounds=AM,m=met(A)),warn="dos formas",strictNull=["date"])
rows=[["31/02/2026" if i<18 else r[0] if i<36 else D(2031,1,5)]+r[1:] for i,r in enumerate(hrows(A))]
IM=rr(A); IM[0]["date"]=IM[2]["date"]=None
save("F10","Una fecha imposible (31/02) y otra futura (2031)",[("Hoyos",[HH]+rows)],dict(accept=True,rounds=IM,m=met(A)),warn="imposible o futura",strictNull=["date"])
rows=[r if i%18==0 else [None]*4+r[4:] for i,r in enumerate(hrows(A))]
save("F11","Fecha y torneo escritos solo en la primera línea de cada vuelta",[("Hoyos",[HH]+rows)],ok(A))
save("F12","Pestaña de un torneo y pestaña resumen con todos los hoyos repetidos",[("Hoyos",[HH]+hrows(A)),("Hoyos copia",[HH]+hrows(A[:2]))],ok(A),warn="duplicad")
rows=hrows(A); rows[4][6]=1; rows[4][5]=5
save("F13","Un golpe en un par 5 (imposible)",[("Hoyos",[HH]+rows)],dict(accept=True,rounds=[dict(rr(A)[0],nHoles=17,score=rr(A)[0]["score"]-A[0]["holes"][4]["sc"],par=68,tp=rr(A)[0]["score"]-A[0]["holes"][4]["sc"]-68)]+rr(A[1:]),m=met(A[1:])),warn="v[aá]lidos",free=["gir","fir","scr","par3","par4","par5"])
save("F14","Vuelta de menos de 58 golpes sin par ni número de hoyos",[("Vueltas",[["Fecha","Torneo","Tipo","Golpes","Putts"]]+[[r["date"],r["event"],r["type"],tot(r)["score"],tot(r)["putts"]] for r in B[:4]]+[[D(2026,11,14),"Trofeo Imaginario","Torneo",38,15]])],dict(accept=True,rounds=rr(B[:4],par=None,tp=None)+[dict(date="2026-11-14",event="Trofeo Imaginario",rnd=1,type="Torneo",score=38,par=None,tp=None,nHoles=None)],m={k:v for k,v in met(B[:4],NR+("tp","gir","fir","birdies","bogeys","dbl","threep")).items()}),warn="9 o de 18")
save("F15","Dos jugadoras y ninguna es la de la ficha",[("Hoyos",[["Jugadora"]+HH]+[["Carla Ejemplo Ruiz"]+r for r in hrows(A)]+[["Marta Prueba Jiménez"]+r for r in hrows(O)])],dict(accept=False),file="F15 - equipo.xlsx")
rows=[["Media",None,None,round(sum(r[3] for r in RW)/6)]+[None]*10,["Total",None,None,444]+[None]*10]
save("F16","Tabla por vuelta con filas de media y total debajo",[("Vueltas",[RH]+RW+rows)],dict(accept=True,rounds=rr(B),m=met(B,NR+("fir",))))
import csv,io
def csvf(fn,rows,enc,sep):
    f=io.StringIO(); w=csv.writer(f,delimiter=sep,lineterminator="\r\n")
    for r in rows: w.writerow(["" if v is None else v.strftime("%d/%m/%Y") if isinstance(v,dt.date) else v for v in r])
    open("xlsx/"+fn,"wb").write(f.getvalue().encode(enc))
save("F17","CSV español (punto y coma, tildes de Windows, día/mes/año)",[("x",[["x"]])],ok(A),file="F17 - Lucía Prueba Sánchez.xlsx")
import os; os.remove("xlsx/F17 - Lucía Prueba Sánchez.xlsx"); CASES[-1]["file"]="F17 - Lucía Prueba Sánchez.csv"; csvf(CASES[-1]["file"],[HH]+hrows(A),"cp1252",";")
rw=[r+[13] for r in [rrow(x) for x in B5]]
save("F18","Calles en recuento con una columna «Calles posibles» (13)",[("Vueltas",[RH+["Calles posibles"]]+rw)],dict(accept=True,rounds=rr(B5),m=met(B5,NR)))
save("F19","Solo hoyo, par y golpes: nada más",[("Hoyos",[HH[:7]]+[r[:7] for r in hrows(A)])],dict(accept=True,rounds=rr(A),m=met(A,("gir","fir","scr","putts","threep","pen"))))
rows=[[r[0],r[1],r[4],r[5],r[6],r[7],r[8],r[9]] for r in hrows(A[:1]+[dict(A[1],date=A[0]["date"])])]
Q=rr(A[:1]+[dict(A[1],date=A[0]["date"])],type=None,rnd=None)
save("F20","36 hoyos el mismo día sin número de vuelta",[("Hoyos",[["Fecha","Torneo","Hoyo","Par","Golpes","Calle","GIR","Putts"]]+rows)],dict(accept=True,rounds=Q,m=met(A[:2],("pen",))),warn="tipo|torneo o")
for c in CASES:   # recuento de calles sin saber cuántas salidas hay: el % no se puntúa salvo en C37
    m=c["exp"].get("m")
    if m and m.get("fir",0) is None and "fir" not in c.get("free",[]): c.setdefault("free",[]).append("fir")
# El Excel no trae número de vuelta: no se deduce del orden de las fechas (podría faltar la primera vuelta)
for c in CASES:
    if c["id"] in "C22 C23 C24 C25 C26 C28 C29 C30 C31 F04 F05 F06 F14 F16 F18".split():
        for r in c["exp"]["rounds"]: r["rnd"]=None
CASES.sort(key=lambda c:"CNPF".index(c["id"][0]))
s=json.dumps(CASES,ensure_ascii=False,indent=1); open("esperado.json","w").write(s)
print(len(CASES),"archivos; esperado.json sha256",hashlib.sha256(s.encode()).hexdigest()[:16],dt.datetime.now().isoformat(timespec="seconds"))
