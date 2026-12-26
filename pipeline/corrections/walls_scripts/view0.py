import sys; from lib import *
x0,z0,x1,z1=map(float,sys.argv[1:5]); res=float(sys.argv[5]); im=pcrs(x0,z0,x1,z1,res); ticks(im,x0,z0,res,int(sys.argv[7]) if len(sys.argv)>7 else 10); cv2.imwrite(sys.argv[6],im,[1,90])
