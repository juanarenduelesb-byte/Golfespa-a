"""PDF ficticios que imitan el «Resumen Estadístico» de RFEG Golf Stats. Ningún dato es real."""
import os, json, copy; os.chdir(os.path.dirname(os.path.abspath(__file__))); os.makedirs("xlsx/pdf",exist_ok=True)
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
C4=["Res.","Ref.","Temp.","Muestra."]; CX=[194,296,398,500]
BASE=[("Resultado",[("Vueltas completas",C4,[("Score 1/2","74.33","75.00","73.10","3")]),("Promedio PARES 3,4 y 5",C4,[("Pares 3","3.17","3.50","3.20","4.00"),("Pares 4","4.23","4.20","4.18","10.00"),("Pares 5","5","4.90","4.88","4.00")]),("Otras",C4,[("Penalidad desde el Tee","0.33","0.00","0.2","1 / 3"),("Otras penalidades","0.67","0.00","0.1","2 / 3")])]),
("Salida",[("Precisión",C4,[("Cogidas","71.43%","65.00%","68.10%","10.00 / 14.00"),("Falladas","28.57%","35.00%","31.90%","4.00 / 14.00")])]),
("Aproximacion",[("Green en regulacion",C4,[("Cogidos","61.11%","62.00%","64.00%","11.00 / 18.00"),("Fallados","38.89%","38.00%","36.00%","7.00 / 18.00")]),("Precisión a bandera según distancia (metros)",C4,[(d,"5.5","6.00","5.80","2.00 (12%)") for d in ["0-40","41-60","61-80","81-100","101-120","121-140","141-160"]])]),
("Recuperacion",[("Promedio",C4,[("Up & Down","47.62%","40.00%","45%","21"),("Sand Save","50%","35.00%","41%","2"),("Scramble U&D","42.86%","40.00%","44.1%","21")])]),
("Putts",[("Promedio de Putts",C4,[("Por vuelta","30.67","32.00","31.40","3"),("greenes a 3 Putts","0.67","1.00","0.8","3")]),("Strokes Gained Putting",["SGP","1/2 Putts / Ref","Temp.","Muestra."],[("SGP Promedio/día","-0.42","","","55 (100.00%)")])]),
("Mental",[("",C4,[("Autoconfianza","8","6.00 / 2.00","7.9 / 0.1","3"),("Rutina de Pre-Golpe","7","6.00 / 1.00","7.5 / -0.5","3")])])]
def make(fn,data,player="Lucía Prueba Sánchez",event="Campeonato Ficticio de Prueba 2026",perpage=99,title=True,site=True,round_="",enc=None,rep=False):
    c=canvas.Canvas("xlsx/pdf/"+fn,encrypt=enc); T=lambda x,y,t,ce=False:(c.setFont("Helvetica",9),(c.drawCentredString if ce else c.drawString)(x,y,t))
    def head():
        if title: T(420,815,"Resumen Estadístico")
        T(320,802,"Generado por: Usuario Ficticio")
    head()
    if event: T(150,740,"Estadísticas torneo: "+event)
    if player: T(45,727,"Nombre Jugador"); T(173,727,player); T(300,727,"HCP:"); T(428,727,"5")
    T(45,713,"Vuelta:"+(" "+round_ if round_ else "")); y=670; n=0
    def foot():
        if site: T(45,20,"www.rfegolfstats.es")
    for sec,gs in data:
        T(45,y,sec); y-=14
        for title_,cols,rows in gs:
            def gh():
                T(52,y,title_[:34]); [T(x,y,t,True) for x,t in zip(CX,cols)]
            gh(); y-=14
            for r in rows:
                if n>=perpage or y<50:
                    foot(); c.showPage(); head(); y=760; n=0
                    if rep: T(45,y,sec); y-=14; gh(); y-=14
                T(72,y,r[0]); [T(x,y,v,True) for x,v in zip(CX,r[1:5]) if v]
                if len(r)>5: T(r[5][0],y,r[5][1],True)
                y-=14; n+=1
    foot(); c.save()
OK=dict(score=74.33,p3=3.17,p4=4.23,p5=5,fir=71.43,gir=61.11,ud=47.62,ss=50,scr=42.86,putts=30.67,sgp=-0.42,pen=1.0,n=3); OK["3p"]=0.67
R=[]
def case(id,t,exp,warn=None,err=None,who="full",**k):
    d=copy.deepcopy(BASE); f=k.pop("mod",None)
    if f: d=f(d) or d
    fn=id+".pdf"
    if "raw" in k: k["raw"](fn)
    else: make(fn,d,**k)
    R.append(dict(id=id,title=t,file=fn,exp=exp,warn=warn,err=err,who=who))
def setv(sec,row,**v):
    def f(d):
        for s,gs in d:
            if s==sec:
                for g in gs:
                    for i,r in enumerate(g[2]):
                        if r[0]==row: r=list(r); [r.__setitem__(int(k[1:]),x) for k,x in v.items()]; g[2][i]=tuple(r)
    return f
def rm(sec,row):
    def f(d):
        for s,gs in d:
            if s==sec:
                for g in gs: g[2][:]=[r for r in g[2] if r[0]!=row]
    return f
W=lambda **k:{**OK,**{("3p" if a=="p3t" else a):b for a,b in k.items()}}
case("P01","Control",OK)
case("P02","Falta la referencia de una fila (hueco en medio)",OK,mod=setv("Salida","Cogidas",_2=""))
case("P03","Falta el resultado y quedan la referencia y la temporada",W(fir=None),warn="Calles",mod=setv("Salida","Cogidas",_1=""))
case("P04","Solo una de las dos penalidades",W(pen=None),warn="Penalidades",mod=rm("Resultado","Otras penalidades"))
case("P05","Decimales con coma",OK,mod=lambda d:[(s,[(t,c,[tuple([r[0]]+[v.replace(".",",") for v in r[1:]]) for r in rs]) for t,c,rs in gs]) for s,gs in d])
case("P06","Porcentaje imposible (714.3%)",W(fir=None),warn="Calles.*posible",mod=setv("Salida","Cogidas",_1="714.3%"))
case("P07","Score imposible (7.43)",W(score=None,n=None),warn="Score.*posible",mod=setv("Resultado","Score 1/2",_1="7.43"))
case("P08","0% con muestra 0 (nunca estuvo en bunker)",W(ss=None),warn="bunker",mod=setv("Recuperacion","Sand Save",_1="0%",_4="0"))
case("P09","El porcentaje no cuadra con su muestra",W(gir=None),warn="Greenes.*cuadra",mod=setv("Aproximacion","Cogidos",_1="81.11%"))
case("P10","Dos valores pegados en la misma casilla",W(putts=None),warn="Putts por vuelta.*claro",mod=setv("Putts","Por vuelta",_1="30.67 32"))
case("P11","Tabla partida entre páginas, con la cabecera repetida",OK,perpage=11,rep=True)
case("P12","Tabla partida entre páginas, sin repetir cabecera",OK,perpage=4)
case("P13","Compañera con nombre casi igual",OK,who="other",player="Lucía Prueba Santos")
case("P14","Otra jugadora",OK,who="other",player="Carla Ejemplo Ruiz")
case("P15","Nombre en mayúsculas y sin tildes",OK,player="LUCIA PRUEBA SANCHEZ")
case("P16","Sin nombre de jugadora",OK,warn="qué jugadora",who="none",player="")
case("P17","Otro PDF con palabras de golf",None,err="NOT_RFEG",title=False,site=False)
def scan(fn):
    from PIL import Image,ImageDraw; im=Image.new("RGB",(600,800),"white"); ImageDraw.Draw(im).text((50,50),"Resumen Estadistico 74.33",fill="black"); im.save("/tmp/s.png"); c=canvas.Canvas("xlsx/pdf/"+fn); c.drawImage("/tmp/s.png",0,0,595,842); c.save()
case("P18","PDF escaneado (una foto)",None,err="SCAN",raw=scan)
case("P19","PDF con contraseña",None,err="PASS",enc="clave")
def broken(fn): make(fn,BASE); b=open("xlsx/pdf/"+fn,"rb").read(); open("xlsx/pdf/"+fn,"wb").write(b"%PDF-1.4\n"+bytes(400))
case("P20","PDF cortado a medias",None,err="BROKEN",raw=broken)
case("P21","Resumen de una sola vuelta",W(n=1),round_="2",mod=setv("Resultado","Score 1/2",_4="1"))
case("P22","Valor suelto lejos de sus columnas",OK,mod=lambda d:d[0][1][1][2].__setitem__(0,d[0][1][1][2][0]+((565,"99"),)),warn="fuera de sus columnas")
case("P23","Título correcto pero sin tablas",None,err="NO_TABLES",mod=lambda d:[("Otra cosa",[])])
json.dump(R,open("esperado_pdf.json","w"),ensure_ascii=False,indent=1); print(len(R),"PDF")
