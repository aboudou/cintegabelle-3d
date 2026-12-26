import sys; from view3 import *
x0,z0,w,h,res=map(float,sys.argv[1:6]); W=json.load(open(sys.argv[7])); a=pcrs(x0,z0,x0+w,z0+h,res); a=boost(a) if len(sys.argv)>8 else a
cv2.imwrite(sys.argv[6],cross(over(a,W,x0,z0,res),x0,z0,res),[1,90])
