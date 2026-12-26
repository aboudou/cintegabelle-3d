"""trottoirs, marquages et bandes des avenues, lus sur les bandes rectifiees"""
from lib import *
def zone(r,SENT):
    t=r.trs; P=lambda i,s,a,b,n,**k:r.mk('passage',sd(i,f'{s} {a}, {s+.05} {b}'),bandes=n,**k); axe=lambda i,c,m,**k:r.mk('axe',sd(i,c,3),motif=m,**k)
    B=lambda i,s0,s1,d0,d1,ty,te:r.mk(ty,sdq(i,s0,s1,d0,d1),teinte=te)
    # avenue de Boulbonne
    t(27,'9 2.8, 20 2.8, 35 2.8, 55 3.2, 80 3.1, 105 3, 112 3',1.2,cad=True); t(27,'17 -4.45, 40 -4.55, 57 -4.5',.9,cad=True); t(27,'61 -4.5, 96 -4.45, 110 -4.6, 150 -4.2',1.6,cad=True); t(27,'121 3.05, 150 3.25',2,cad=True)
    r.bay(27,22,56,-4.4,-2.6,6,reel=False); r.bay(27,63,111,-4.4,-2.6,9,reel=False); r.bay(27,128,146,1.5,3.1,3,reel=False)
    P(27,18.4,-2.5,1.9,5,largeur=3); P(27,164.3,-2.6,1.6,5,largeur=2.8)
    for a,b in ((14.1,15.7),(57,60.5),(116,117.6),(133.2,134.7),(191.5,195)): B(27,a,b,-2.7,2.3,'bande_transversale','beige')
    # avenue de Calmont
    t(77,'656 -3.1, 680 -3.05, 713 -3',2.2,teinte='beige',bordure='basse',cad=False); t(77,'664 2.8, 680 2.8, 699 2.7',1.85,teinte='beige',bordure='basse',cad=False); t(77,'704 2.65, 714 2.6',1.7,teinte='beige',cad=False)
    axe(77,'5 -.5, 45 -1.3, 85 -.3',[3,9.7]); axe(77,'95 -.2, 150 -.6, 200 -.15, 215 -.3, 232 .5, 290 .3, 400 .5, 500 -.1, 638 .1',[3,1.4])
    # avenue du Lauragais
    axe(26,'5 0, 100 0, 150 .3, 180 .4, 197 -.2, 258 -.5, 320 -.65, 385 -.7, 450 0, 520 0, 575 -.7, 640 -.3, 740 -.1, 800 0',[3,1.35]); axe(26,'935 -.65, 1000 -.8, 1055 -.95, 1080 -.5, 1150 -.3, 1172 .3',[3,1.35])
    r.vt(sd(26,'1077 2.4, 1095 2.5, 1140 2.65, 1151 2.7')+sd(26,'1151 4.7, 1077 4.7'),'massif')
    # avenue du Marechal Clausel (platanes, puis pont)
    t(41,'110 -4.45, 130 -4.3, 150 -4.2, 165 -3.75, 185 -3.4, 200 -3.05, 213 -2.8',2.4,teinte='beige',cad=False); t(41,'230 -4.25, 250 -3.95, 270 -3.6, 340 -3.5',.95,teinte='beige',cad=False); t(41,'236 1.7, 270 1.85, 340 1.8',.45,teinte='beige',cad=False)
    for a,b in ((117.5,125.5),(138.5,148),(156.5,165.5),(171,178.5),(188,206)): r.V.insert(0,(Polygon(sdq(41,a,b,-(5.9 if a<180 else 5.0),-(4.75 if a<180 else 4.0))),'massif'))
    # avenue de la Gare
    axe(97,'27 -3.4, 60 -2.5, 110 -1.1, 140 -.6, 165 .3, 190 .9',[3,3.5]); axe(97,'240 .8, 265 .3, 300 -.3, 330 -.4, 400 -.1, 440 .1, 480 1, 500 1.4, 520 .9, 560 -.4, 600 -.8, 640 0',[3,3.5]); axe(97,'760 .9, 800 .5, 880 .7, 920 .7, 955 .2, 995 -.55',[3,10]); axe(97,'1015 -1, 1050 -1.35, 1110 -1.45',[3,1.33]); r.mk('axe_continu',sd(97,'1128 -1.6, 1150 -1.65, 1180 -1.05, 1200 -.95')); axe(97,'1200 -.95, 1216 -1.3',[3,1.33]); r.mk('axe_continu',sd(97,'1216 -1.3, 1240 -1.1, 1255 -.65, 1275 -.7, 1283 -1.3'))
    P(97,821,-1.2,2.4,5,largeur=4); P(97,1009.5,-3.6,1.9,8,largeur=4.5,etat='use')
    for s in (315,390): B(97,s,s+3,-3,-1.2,'resine_rouge','rouge'); B(97,s,s+3,-.3,1.6,'resine_rouge','rouge')
    B(97,180.5,183,1.2,3,'resine_rouge','rouge')
    # route d'Auterive
    axe(51,'0 1, 100 .7, 200 .4, 300 .5, 400 .5, 500 .3, 600 .5, 660 .7, 685 -.2, 710 .3, 725 -.6, 740 -1.1, 750 -.9, 760 0, 790 .4, 812 .4',[3,1.33]); P(51,806,-2.8,4.6,9,largeur=3); B(51,793.2,796.2,-2,-.2,'resine_rouge','rouge'); B(51,793.2,796.2,1.3,3,'resine_rouge','rouge')
    # chemin de Planole
    t(45,'583 3.25, 600 3.3, 611 3.4',.95,cad=False,bordure='basse'); t(45,'637 3.8, 650 3.65, 680 3.75, 700 3.9, 720 4.2, 735 4.3',1.35,cad=False,bordure='basse'); axe(45,'478 1.2, 510 1.2',[1.4,5]); t(45,'749 3.6, 757 3.1',2,cad=False,bordure='basse')
    r.bay(75,7,28,1.5,3.5,4,reel=False)
    # chemin du Stade
    t(50,'9 2.35, 25 2.35',1.15,'beton','clair',cad=False); t(50,'28 2.4, 50 2.55, 58 2.6',1.5,cad=False); t(50,'65 2.6, 80 2.65, 95 2.45, 105 2.05, 115 2.25',1.3,cad=False)
    # chemins et sentiers non revetus
    for i,(w,off,m) in SENT.items(): 
        c=strip.C[i]; L=c['L']; r.ch(Polygon(sd(i,off if isinstance(off,str) else f'0 {off-w/2}, {L} {off-w/2}',2)+sd(i,f'0 {off+w/2}, {L} {off+w/2}',2)[::-1]).buffer(0),m,'beige' if m=='gravier' else 'brun')
